// Syncs the planner between a person's devices (EPIC.md Phase 2). This device's own log is unchanged
// and also serves as the outbox: an event in it that the shared log does not hold yet is pending, and is
// sent after every hello until the server sends it back with its seq. Events received from the server
// are stored beside the device's log, so a device that opens offline still shows the planner as it last
// received it, with its pending events applied. The replica (replica.ts) applies the events; this module
// stores, sends and receives them.

import { z } from 'zod';
import { EMPTY_DISCUSSIONS } from '../discussion/fold';
import type { DiscussionState } from '../discussion/types';
import type { PlannerEvent, NewEvent } from '../log/events';
import type { LogStore } from '../log/idb';
import { EMPTY, project, type Projection } from '../log/project';
import type { Connection, Listener } from './connection';
import { toBatches, type ServerMessage, type SharedEvent, type SharedPiece } from './protocol';
import {
  joinSharedLog,
  resumeReplica,
  foldPieces,
  pendingPieces,
  restartReplica,
  view,
  addPending,
  type Replica,
  type Stop,
} from './replica';
import { readSnapshot, SNAPSHOT_VERSION } from './snapshot';
import { isTyping } from './typing';
import { secretsOf, toShareable, withSecrets, type Secrets } from './secrets';

type Doc = Readonly<Record<string, unknown>>;

/** The planner shown on this device. */
export interface DeviceView {
  readonly document: Doc | undefined;
  readonly drafts: Readonly<Record<string, string>>;
  readonly discussions: DiscussionState;
}

export interface SyncStatus {
  /** connecting: hello sent, no welcome yet; on: connected; offline: changes wait here until reconnected;
   *  outdated: this build cannot read the shared log's next event, so changes wait here until the page
   *  is refreshed. */
  readonly state: 'connecting' | 'on' | 'offline' | 'outdated';
  /** Changes this device made that the server has not sent back yet. */
  readonly unsent: number;
  /** Why the server last refused a change, if it did. */
  readonly refused?: string;
}

/** The interface the log adapter (log/adapter.ts) uses to sync. */
export interface SyncPort {
  /** Reads the shared log stored with `log`; `local` is this device's own planner. `onView` is called
   *  after each change from the server. Resolves with the planner to show now. */
  readonly start: (
    log: LogStore,
    local: Projection,
    onView: (view: DeviceView) => void,
  ) => Promise<DeviceView>;
  /** Registers an event about to be appended to this device's log; `document` is the planner after it.
   *  Returns a function to call with the event's step once it is appended. */
  readonly writing: (event: NewEvent, document: unknown) => (step: number) => void;
}

export interface SyncOptions {
  readonly connect: (listener: Listener) => Connection;
  readonly onStatus?: (status: SyncStatus) => void;
  /** Shared events between checkpoints of the shared log. */
  readonly checkpointEvery?: number;
  /** How long typing waits to be sent, so a run of it can be sent as one event. */
  readonly typingWaitMs?: number;
  readonly newDevice?: () => string;
}

interface ClientState {
  log: LogStore | undefined;
  replica: Replica | undefined;
  /** Shareable events written but not yet assigned a step by this device's log. */
  inFlight: readonly NewEvent[];
  secrets: Secrets;
  connection: Connection | undefined;
  welcomed: boolean;
  /** True once this device has sent any event to the server, so it is one of the planner's devices. */
  sent: boolean;
  onView: ((view: DeviceView) => void) | undefined;
  /** This device's steps at or below this are already shared, or were discarded on joining. */
  sharedThrough: number;
  sinceCheckpoint: number;
  /** True when the planner stored on this device passed over an event. The device receives the shared
   *  log again when it next connects, and then replaces what it stored. */
  damaged: boolean;
  /** The highest step sent since the last welcome. */
  sentThrough: number;
  typingTimer: ReturnType<typeof setTimeout> | undefined;
  /** The parts received of a snapshot that is still arriving. */
  snapshotParts: readonly string[];
  /** The seq this device last asked the server to send again from, after an event did not arrive. */
  askedFrom: number | undefined;
  /** Queued writes to the stored shared log, run one after another. */
  logWrites: Promise<void>;
  status: SyncStatus;
}

interface Client {
  readonly state: ClientState;
  readonly options: SyncOptions;
}

const DEVICE = 'device';
// Stored under its original key, so devices that already hold it keep it.
const SHARED_THROUGH = 'floor';
const SENT = 'sent';
const TYPING_WAIT_MS = 2000;

const deviceOf = async (log: LogStore, made: () => string): Promise<string> => {
  const known = z.string().safeParse(await log.readMeta(DEVICE));
  if (known.success) return known.data;
  const device = made();
  await log.writeMeta(DEVICE, device);
  return device;
};

const withStep = (event: NewEvent, step: number): PlannerEvent => ({ ...event, step });

const deviceView = ({ state }: Client): DeviceView => {
  const replica = state.replica;
  if (replica === undefined)
    return { document: undefined, drafts: {}, discussions: EMPTY_DISCUSSIONS };
  const seen = project(
    state.inFlight.map((event) => withStep(event, 0)),
    view(replica),
  );
  return {
    document: withSecrets(seen.document, state.secrets),
    drafts: seen.drafts,
    discussions: seen.discussions,
  };
};

const reportStatus = (client: Client, change: Partial<SyncStatus> = {}): void => {
  const { state, options } = client;
  const unsent = (state.replica?.pending.length ?? 0) + state.inFlight.length;
  state.status = { ...state.status, ...change, unsent };
  options.onStatus?.(state.status);
};

const queueLogWrite = (client: Client, act: (log: LogStore) => Promise<void>): void => {
  const { state } = client;
  const log = state.log;
  if (log === undefined) return;
  state.logWrites = state.logWrites
    .then(() => act(log))
    .catch(() => {
      // A failed write is ignored: the server sends the missing events again after the next hello.
    });
};

/** Records that this device takes part in the shared log, so what it wrote is never discarded. */
const markSent = (client: Client): void => {
  const { state } = client;
  if (state.sent) return;
  state.sent = true;
  queueLogWrite(client, (log) => log.writeMeta(SENT, true));
};

/** Sends the pending events not sent since the last welcome, with typing combined. */
const sendPending = (client: Client): void => {
  const { state } = client;
  clearTimeout(state.typingTimer);
  state.typingTimer = undefined;
  if (!state.welcomed || state.replica === undefined) return;
  const pieces = pendingPieces(state.replica, state.sentThrough);
  if (pieces.length === 0) return;
  state.sentThrough = state.replica.pending.at(-1)?.step ?? state.sentThrough;
  markSent(client);
  toBatches(pieces).forEach((batch) => state.connection?.send({ type: 'append', pieces: batch }));
};

/** Sends a new event: typing after a short wait, with what was typed meanwhile, and the rest at once. */
const sendSoon = (client: Client, event: PlannerEvent): void => {
  const { state, options } = client;
  if (!isTyping(event)) {
    sendPending(client);
    return;
  }
  if (state.typingTimer !== undefined) return;
  state.typingTimer = setTimeout(() => {
    sendPending(client);
  }, options.typingWaitMs ?? TYPING_WAIT_MS);
};

const advanceSharedThrough = (client: Client, step: number): void => {
  const { state } = client;
  if (step <= state.sharedThrough) return;
  state.sharedThrough = step;
  queueLogWrite(client, (log) => log.writeMeta(SHARED_THROUGH, step));
};

/** Returns the events this device wrote that the shared log does not hold, with secrets removed. */
const pendingOf = async (log: LogStore, device: string, sharedThrough: number) => {
  const mine = new Set(await log.sharedSteps(device, sharedThrough));
  const written = await log.readAfter(sharedThrough);
  return written.flatMap((event): readonly PlannerEvent[] => {
    const shared = mine.has(event.step) ? undefined : toShareable(event);
    return shared === undefined ? [] : [withStep(shared, event.step)];
  });
};

const start = async (
  client: Client,
  log: LogStore,
  local: Projection,
  onView: (view: DeviceView) => void,
): Promise<DeviceView> => {
  const { state, options } = client;
  const device = await deviceOf(log, options.newDevice ?? (() => crypto.randomUUID()));
  const sharedThrough = z
    .number()
    .catch(0)
    .parse(await log.readMeta(SHARED_THROUGH));
  const from = (await log.readCheckpoint('shared')) ?? EMPTY;
  const confirmed = project(await log.readSharedAfter(from.step), from);
  state.log = log;
  state.damaged = !(await log.hasSharedThrough(confirmed.step));
  state.sharedThrough = sharedThrough;
  state.sent = (await log.readMeta(SENT)) === true;
  state.secrets = secretsOf(local.document);
  state.replica = resumeReplica(device, confirmed, await pendingOf(log, device, sharedThrough));
  state.onView = onView;
  state.connection = options.connect(listenerOf(client));
  reportStatus(client, { state: 'connecting' });
  return deviceView(client);
};

const beginWrite = (client: Client, event: NewEvent, document: unknown) => {
  const { state } = client;
  state.secrets = secretsOf(document);
  const shared = state.replica === undefined ? undefined : toShareable(event);
  if (shared === undefined) return (): void => undefined;
  state.inFlight = [...state.inFlight, shared];
  reportStatus(client);
  return (step: number): void => {
    // Discarded on joining while it was being appended: it stays in this device's log, unsent.
    if (!state.inFlight.includes(shared) || state.replica === undefined) {
      advanceSharedThrough(client, step);
      return;
    }
    state.inFlight = state.inFlight.filter((other) => other !== shared);
    const event = withStep(shared, step);
    state.replica = addPending(state.replica, event);
    sendSoon(client, event);
    reportStatus(client);
  };
};

/** Handles the server's reply to hello. A device that has never synced and finds a planner on the
 *  server uses that planner and discards its pending events; then it sends everything still pending. */
const handleWelcome = (client: Client, head: number): void => {
  const { state } = client;
  const before = state.replica;
  if (before === undefined) return;
  // Only a device that has never sent an event joins; one that has is already in the shared log.
  const joining = !state.sent && before.seq === 0 && head > 0;
  state.replica = joining ? joinSharedLog(before, head) : before;
  if (joining) {
    advanceSharedThrough(
      client,
      Math.max(state.sharedThrough, ...before.pending.map((event) => event.step)),
    );
    state.inFlight = [];
  }
  state.welcomed = true;
  state.sentThrough = 0;
  sendPending(client);
  reportStatus(client, { state: 'on' });
};

/** Stores the events just applied, and checkpoints the shared log every `checkpointEvery` events. */
const storeShared = (
  client: Client,
  fresh: readonly SharedEvent[],
  confirmed: Projection,
): void => {
  const { state, options } = client;
  if (state.damaged) {
    state.damaged = false;
    queueLogWrite(client, (log) => log.resetShared(confirmed));
    return;
  }
  queueLogWrite(client, (log) => log.appendShared(fresh));
  state.sinceCheckpoint = state.sinceCheckpoint + fresh.length;
  if (state.sinceCheckpoint < (options.checkpointEvery ?? 500)) return;
  state.sinceCheckpoint = 0;
  queueLogWrite(client, (log) => log.writeCheckpoint(confirmed, 'shared'));
};

/** Once the server holds everything this device wrote, raises `sharedThrough` so the next load reads
 *  fewer events. */
const noteAllShared = (client: Client, before: Replica): void => {
  const { state } = client;
  const last = before.pending.at(-1);
  if (last === undefined || state.replica?.pending.length !== 0 || state.inFlight.length > 0)
    return;
  advanceSharedThrough(client, last.step);
};

const sayHello = (client: Client, replica: Replica): void => {
  const { state } = client;
  state.welcomed = false;
  state.snapshotParts = [];
  state.connection?.send({
    type: 'hello',
    device: replica.device,
    after: replica.seq,
    snapshots: SNAPSHOT_VERSION,
  });
};

/** Stops syncing until the page is refreshed. What this device writes stays in its log, and is sent
 *  after the refresh. */
const stopOutdated = (client: Client): void => {
  const { state } = client;
  state.welcomed = false;
  reportStatus(client, { state: 'outdated' });
  state.connection?.close();
};

/** Handles a replica that stopped. The server sends a missing event again after another hello. If it
 *  is still missing then, this build could not read the message it came in. */
const handleStop = (client: Client, replica: Replica, stop: Stop): void => {
  const { state } = client;
  if (stop === 'unreadable' || state.askedFrom === replica.seq) {
    stopOutdated(client);
    return;
  }
  state.askedFrom = replica.seq;
  state.replica = { ...replica, waiting: [] };
  sayHello(client, replica);
};

const handleShared = (client: Client, pieces: readonly SharedPiece[]): void => {
  const { state } = client;
  const before = state.replica;
  if (before === undefined) return;
  const { replica, fresh, stop } = foldPieces(before, pieces);
  state.replica = replica;
  if (fresh.length > 0) storeShared(client, fresh, replica.confirmed);
  noteAllShared(client, before);
  // An event that only confirms what was pending can still change the planner shown, after a snapshot.
  const confirmedOnly = fresh.length === 0 && replica.pending.length < before.pending.length;
  if (confirmedOnly || fresh.some((shared) => shared.origin !== replica.device))
    state.onView?.(deviceView(client));
  if (fresh.length > 0 || confirmedOnly) reportStatus(client);
  if (stop !== undefined) handleStop(client, replica, stop);
};

type SnapshotPart = Extract<ServerMessage, { type: 'snapshot' }>;

/** Handles one part of a snapshot. With the last part, the snapshot replaces the confirmed planner.
 *  Parts arrive in order. What this device wrote stays pending until the server confirms it. */
const handleSnapshot = (client: Client, { seq, index, count, text }: SnapshotPart): void => {
  const { state } = client;
  if (state.replica === undefined || index !== state.snapshotParts.length) return;
  state.snapshotParts = [...state.snapshotParts, text];
  if (state.snapshotParts.length < count) return;
  const confirmed = readSnapshot({ seq, parts: state.snapshotParts });
  state.snapshotParts = [];
  if (confirmed === undefined || seq <= state.replica.seq) return;
  state.replica = restartReplica(state.replica, confirmed);
  state.damaged = false;
  state.sinceCheckpoint = 0;
  queueLogWrite(client, (log) => log.resetShared(confirmed));
  state.onView?.(deviceView(client));
  reportStatus(client);
};

/** Handles a refused event: it stays in this device's log and is no longer sent. */
const handleRefused = (client: Client, originStep: number, reason: string): void => {
  const { state } = client;
  const replica = state.replica;
  if (replica === undefined) return;
  state.replica = {
    ...replica,
    pending: replica.pending.filter((event) => event.step !== originStep),
  };
  state.onView?.(deviceView(client));
  reportStatus(client, { refused: reason });
};

/** Empties a damaged replica, so the server sends the shared log again. It waits for a connection, so a
 *  device opened offline still shows the planner it had. */
const restartIfDamaged = (client: Client, replica: Replica): Replica => {
  if (!client.state.damaged) return replica;
  markSent(client);
  return restartReplica(replica, EMPTY);
};

const isOutdated = ({ state }: Client): boolean => state.status.state === 'outdated';

const listenerOf = (client: Client): Listener => ({
  opened: () => {
    const { state } = client;
    if (state.replica === undefined || isOutdated(client)) return;
    state.replica = restartIfDamaged(client, state.replica);
    sayHello(client, state.replica);
  },
  heard: (message) => {
    if (isOutdated(client)) return;
    switch (message.type) {
      case 'welcome': {
        handleWelcome(client, message.head);
        break;
      }
      // What arrives before welcome is ignored: the server sends it all after hello, in order.
      case 'shared': {
        if (client.state.welcomed) handleShared(client, message.pieces);
        break;
      }
      case 'snapshot': {
        if (client.state.welcomed) handleSnapshot(client, message);
        break;
      }
      case 'refused': {
        handleRefused(client, message.originStep, message.reason);
      }
    }
  },
  hiding: () => {
    sendPending(client);
  },
  lost: () => {
    const { state } = client;
    state.welcomed = false;
    if (!isOutdated(client)) reportStatus(client, { state: 'offline' });
  },
});

/** Creates the sync client. The log adapter calls `start` once it has read this device's log. */
export const syncClient = (options: SyncOptions): SyncPort & { readonly close: () => void } => {
  const client: Client = {
    options,
    state: {
      log: undefined,
      replica: undefined,
      inFlight: [],
      secrets: {},
      connection: undefined,
      welcomed: false,
      sent: false,
      onView: undefined,
      sharedThrough: 0,
      sinceCheckpoint: 0,
      damaged: false,
      sentThrough: 0,
      typingTimer: undefined,
      snapshotParts: [],
      askedFrom: undefined,
      logWrites: Promise.resolve(),
      status: { state: 'connecting', unsent: 0 },
    },
  };
  return {
    start: (log, local, onView) => start(client, log, local, onView),
    writing: (event, document) => beginWrite(client, event, document),
    close: () => client.state.connection?.close(),
  };
};
