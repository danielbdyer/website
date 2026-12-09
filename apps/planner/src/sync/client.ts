// The planner, shared between a person's devices (EPIC.md Phase 2). This device's own log stays
// what it was, and doubles as the outbox: an event in it the shared log doesn't hold yet is pending,
// sent on every hello until the server sends it back in its place. What the server sends is kept
// beside the device's log, so a device that opens offline still shows the planner as it last heard
// it, with what it wrote since laid on top. The replica (replica.ts) does the folding; this is the
// part that keeps, sends and listens. Written here, so it meets the house's bar from birth.

import { z } from 'zod';
import type { PlannerEvent, NewEvent } from '../log/events';
import type { LogStore } from '../log/idb';
import { EMPTY, project, type Projection } from '../log/project';
import type { Connection, Listener } from './connection';
import { toBatches, type Piece, type SharedEvent, type SharedPiece } from './protocol';
import {
  joinSharedLog,
  piecesOf,
  resumeReplica,
  foldPieces,
  view,
  addPending,
  type Replica,
} from './replica';
import { secretsOf, toShareable, withSecrets, type Secrets } from './secrets';

type Doc = Readonly<Record<string, unknown>>;

/** The planner as this device should show it. */
export interface DeviceView {
  readonly document: Doc | undefined;
  readonly drafts: Readonly<Record<string, string>>;
}

export interface SyncStatus {
  /** connecting: saying hello; on: in step with the server; offline: kept here until the line is back. */
  readonly state: 'connecting' | 'on' | 'offline';
  /** Changes this device made that the server hasn't sent back yet. */
  readonly unsent: number;
  /** Why the server last refused a change, if it did. */
  readonly refused?: string;
}

/** What the log adapter (log/adapter.ts) asks of the sync. */
export interface SyncPort {
  /** Read the shared log beside `log`; `local` is this device's own planner. `shown` hears each
   *  change the server brings. Answers the planner to show now. */
  readonly start: (
    log: LogStore,
    local: Projection,
    shown: (view: DeviceView) => void,
  ) => Promise<DeviceView>;
  /** An event on its way into this device's log, made from `document`; the answer is told its step. */
  readonly writing: (event: NewEvent, document: unknown) => (step: number) => void;
}

export interface SyncOptions {
  readonly connect: (listener: Listener) => Connection;
  readonly onStatus?: (status: SyncStatus) => void;
  /** Shared events between checkpoints of the shared log. */
  readonly checkpointEvery?: number;
  readonly newDevice?: () => string;
}

interface ClientState {
  log: LogStore | undefined;
  replica: Replica | undefined;
  /** Shareable events written but not yet given a step by this device's log. */
  inFlight: readonly NewEvent[];
  secrets: Secrets;
  connection: Connection | undefined;
  welcomed: boolean;
  /** This device has sent the server something, ever: it is one of the planner's devices. */
  sent: boolean;
  shown: ((view: DeviceView) => void) | undefined;
  /** This device's steps at or below this are shared, or were set aside on joining. */
  floor: number;
  sinceCheckpoint: number;
  /** Writes to the shared log, one after another. */
  keeping: Promise<void>;
  status: SyncStatus;
}

interface Client {
  readonly cell: ClientState;
  readonly options: SyncOptions;
}

const DEVICE = 'device';
const FLOOR = 'floor';
const SENT = 'sent';

const deviceOf = async (log: LogStore, made: () => string): Promise<string> => {
  const known = z.string().safeParse(await log.readMeta(DEVICE));
  if (known.success) return known.data;
  const device = made();
  await log.writeMeta(DEVICE, device);
  return device;
};

const withStep = (event: NewEvent, step: number): PlannerEvent => ({ ...event, step });

const deviceView = ({ cell }: Client): DeviceView => {
  const replica = cell.replica;
  if (replica === undefined) return { document: undefined, drafts: {} };
  const seen = project(
    cell.inFlight.map((event) => withStep(event, 0)),
    view(replica),
  );
  return { document: withSecrets(seen.document, cell.secrets), drafts: seen.drafts };
};

const reportStatus = (client: Client, change: Partial<SyncStatus> = {}): void => {
  const { cell, options } = client;
  const unsent = (cell.replica?.pending.length ?? 0) + cell.inFlight.length;
  cell.status = { ...cell.status, ...change, unsent };
  options.onStatus?.(cell.status);
};

const queueLogWrite = (client: Client, act: (log: LogStore) => Promise<void>): void => {
  const { cell } = client;
  const log = cell.log;
  if (log === undefined) return;
  cell.keeping = cell.keeping
    .then(() => act(log))
    .catch(() => {
      // The shared log is the server's to give again: a device that couldn't keep it hears it next hello.
    });
};

const send = (client: Client, pieces: readonly Piece[]): void => {
  const { cell } = client;
  if (pieces.length === 0) return;
  if (!cell.sent) {
    cell.sent = true;
    queueLogWrite(client, (log) => log.writeMeta(SENT, true));
  }
  toBatches(pieces).forEach((batch) => cell.connection?.send({ type: 'append', pieces: batch }));
};

const raiseFloor = (client: Client, step: number): void => {
  const { cell } = client;
  if (step <= cell.floor) return;
  cell.floor = step;
  queueLogWrite(client, (log) => log.writeMeta(FLOOR, step));
};

/** The events this device wrote that the shared log doesn't hold, as they may be shared. */
const pendingOf = async (log: LogStore, device: string, floor: number) => {
  const mine = new Set(await log.sharedSteps(device, floor));
  const written = await log.readAfter(floor);
  return written.flatMap((event): readonly PlannerEvent[] => {
    const shared = mine.has(event.step) ? undefined : toShareable(event);
    return shared === undefined ? [] : [withStep(shared, event.step)];
  });
};

const start = async (
  client: Client,
  log: LogStore,
  local: Projection,
  shown: (view: DeviceView) => void,
): Promise<DeviceView> => {
  const { cell, options } = client;
  const device = await deviceOf(log, options.newDevice ?? (() => crypto.randomUUID()));
  const floor = z
    .number()
    .catch(0)
    .parse(await log.readMeta(FLOOR));
  const from = (await log.readCheckpoint('shared')) ?? EMPTY;
  const confirmed = project(await log.readSharedAfter(from.step), from);
  cell.log = log;
  cell.floor = floor;
  cell.sent = (await log.readMeta(SENT)) === true;
  cell.secrets = secretsOf(local.document);
  cell.replica = resumeReplica(device, confirmed, await pendingOf(log, device, floor));
  cell.shown = shown;
  cell.connection = options.connect(listenerOf(client));
  reportStatus(client, { state: 'connecting' });
  return deviceView(client);
};

const beginWrite = (client: Client, event: NewEvent, document: unknown) => {
  const { cell } = client;
  cell.secrets = secretsOf(document);
  const shared = cell.replica === undefined ? undefined : toShareable(event);
  if (shared === undefined) return (): void => undefined;
  cell.inFlight = [...cell.inFlight, shared];
  reportStatus(client);
  return (step: number): void => {
    // Set aside on joining while it was on its way: kept here, never sent.
    if (!cell.inFlight.includes(shared) || cell.replica === undefined) {
      raiseFloor(client, step);
      return;
    }
    cell.inFlight = cell.inFlight.filter((other) => other !== shared);
    const event = withStep(shared, step);
    cell.replica = addPending(cell.replica, event);
    if (cell.welcomed) send(client, piecesOf(cell.replica.device, event));
    reportStatus(client);
  };
};

/** The server's answer to hello. A device meeting a planner it never shared in takes that planner,
 *  and sets aside what it wrote alone; then everything still pending goes up. */
const handleWelcome = (client: Client, head: number): void => {
  const { cell } = client;
  const before = cell.replica;
  if (before === undefined) return;
  // Only a device that has never sent anything joins: one that has is already part of what it hears.
  const joining = !cell.sent && before.seq === 0 && head > 0;
  cell.replica = joining ? joinSharedLog(before, head) : before;
  if (joining) {
    raiseFloor(client, Math.max(cell.floor, ...before.pending.map((event) => event.step)));
    cell.inFlight = [];
  }
  cell.welcomed = true;
  send(
    client,
    cell.replica.pending.flatMap((event) => piecesOf(before.device, event)),
  );
  reportStatus(client, { state: 'on' });
};

/** Keep what was folded; checkpoint the shared log now and then; and once nothing of this device's
 *  is left pending, raise the floor so the next open reads less. */
const storeShared = (client: Client, fresh: readonly SharedEvent[]): void => {
  const { cell, options } = client;
  const replica = cell.replica;
  if (replica === undefined) return;
  queueLogWrite(client, (log) => log.appendShared(fresh));
  cell.sinceCheckpoint = cell.sinceCheckpoint + fresh.length;
  if (cell.sinceCheckpoint >= (options.checkpointEvery ?? 500)) {
    cell.sinceCheckpoint = 0;
    queueLogWrite(client, (log) => log.writeCheckpoint(replica.confirmed, 'shared'));
  }
  const mine = fresh.filter((shared) => shared.origin === replica.device);
  if (replica.pending.length === 0 && cell.inFlight.length === 0 && mine.length > 0) {
    raiseFloor(client, Math.max(...mine.map((shared) => shared.originStep)));
  }
};

const handleShared = (client: Client, pieces: readonly SharedPiece[]): void => {
  const { cell } = client;
  if (cell.replica === undefined) return;
  const { replica, fresh } = foldPieces(cell.replica, pieces);
  cell.replica = replica;
  if (fresh.length === 0) return;
  storeShared(client, fresh);
  if (fresh.some((shared) => shared.origin !== replica.device)) cell.shown?.(deviceView(client));
  reportStatus(client);
};

/** A change the server won't keep stays in this device's log, and stops being sent. */
const handleRefused = (client: Client, originStep: number, reason: string): void => {
  const { cell } = client;
  const replica = cell.replica;
  if (replica === undefined) return;
  cell.replica = {
    ...replica,
    pending: replica.pending.filter((event) => event.step !== originStep),
  };
  cell.shown?.(deviceView(client));
  reportStatus(client, { refused: reason });
};

const listenerOf = (client: Client): Listener => ({
  opened: () => {
    const { cell } = client;
    const replica = cell.replica;
    if (replica === undefined) return;
    cell.welcomed = false;
    cell.connection?.send({ type: 'hello', device: replica.device, after: replica.seq });
  },
  heard: (message) => {
    if (message.type === 'welcome') handleWelcome(client, message.head);
    // Before its welcome a device hears nothing shared: the replay after hello brings it all, in order.
    else if (message.type === 'shared') {
      if (client.cell.welcomed) handleShared(client, message.pieces);
    } else handleRefused(client, message.originStep, message.reason);
  },
  lost: () => {
    const { cell } = client;
    cell.welcomed = false;
    reportStatus(client, { state: 'offline' });
  },
});

/** The sync, ready for the log adapter to start once it has read this device's log. */
export const syncClient = (options: SyncOptions): SyncPort & { readonly close: () => void } => {
  const client: Client = {
    options,
    cell: {
      log: undefined,
      replica: undefined,
      inFlight: [],
      secrets: {},
      connection: undefined,
      welcomed: false,
      sent: false,
      shown: undefined,
      floor: 0,
      sinceCheckpoint: 0,
      keeping: Promise.resolve(),
      status: { state: 'connecting', unsent: 0 },
    },
  };
  return {
    start: (log, local, shown) => start(client, log, local, shown),
    writing: (event, document) => beginWrite(client, event, document),
    close: () => client.cell.connection?.close(),
  };
};
