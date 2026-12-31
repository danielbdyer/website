// One device's replica of the shared log: the confirmed events in the server's order, plus this
// device's pending events, which the server has not sent back yet. The planner shown is the confirmed
// planner with the pending events applied, so typing never waits for the network. When the server
// sends an event back, it becomes confirmed in the server's order. Once every device has received
// every event, every device holds the projection of the same log in the same order, and so the same
// planner (INV-PLN-004). Pure: the connection and the storage are in other modules.

import type { PlannerEvent, NewEvent } from '../log/events';
import { EMPTY, fold, project, type Projection } from '../log/project';
import {
  joinPieces,
  readEvent,
  toPieces,
  type Piece,
  type SharedEvent,
  type SharedPiece,
  type SharedText,
} from './protocol';

export interface Replica {
  /** This device's id in the shared log. */
  readonly device: string;
  /** The projection of the shared log through `seq`. */
  readonly confirmed: Projection;
  /** The last seq applied to `confirmed`; 0 before any. */
  readonly seq: number;
  /** This device's events the server has not sent back yet, in the order they were written. */
  readonly pending: readonly PlannerEvent[];
  /** Pieces of shared events still waiting for the rest of their event. */
  readonly waiting: readonly SharedPiece[];
}

export const createReplica = (device: string, pending: readonly PlannerEvent[] = []): Replica => ({
  device,
  confirmed: EMPTY,
  seq: 0,
  pending,
  waiting: [],
});

/** Returns the planner shown on this device: the confirmed planner with the pending events applied. */
export const view = (replica: Replica): Projection => project(replica.pending, replica.confirmed);

/** Adds an event this device wrote; it stays pending until the server sends it back. */
export const addPending = (replica: Replica, event: PlannerEvent): Replica => ({
  ...replica,
  pending: [...replica.pending, event],
});

/**
 * When a device that has never synced joins a shared log that already holds a planner, it uses that
 * planner and discards its pending events: they stay in its own log, unsent, and are not applied over
 * a planner it never saw. A device joining an empty shared log sends its events, seed first.
 */
export const joinSharedLog = (replica: Replica, head: number): Replica =>
  replica.seq === 0 && head > 0 ? { ...replica, pending: [] } : replica;

/** Restores a replica from storage: the shared log's projection through `confirmed.step`, and the
 *  pending events. */
export const resumeReplica = (
  device: string,
  confirmed: Projection,
  pending: readonly PlannerEvent[],
): Replica => ({ device, confirmed, seq: confirmed.step, pending, waiting: [] });

/** Why a replica stopped before the end of what it received: the next event in the shared log did not
 *  arrive, or this build cannot read it. */
export type Stop = 'missing' | 'unreadable';

export interface FoldResult {
  readonly replica: Replica;
  /** The events applied, for the device to store. */
  readonly fresh: readonly SharedEvent[];
  readonly stop?: Stop;
}

const readShared = ({ text, ...shared }: SharedText): SharedEvent | undefined => {
  try {
    return { ...shared, event: readEvent(text, shared.seq) };
  } catch {
    return undefined;
  }
};

const applyShared = (replica: Replica, shared: SharedEvent): Replica => ({
  ...replica,
  confirmed: fold(replica.confirmed, { ...shared.event, step: shared.seq }),
  seq: shared.seq,
  pending:
    shared.origin === replica.device
      ? replica.pending.filter((event) => event.step !== shared.originStep)
      : replica.pending,
});

/** Applies one event if it is the next in the shared log. An event already applied changes nothing. */
const foldNext = (folded: FoldResult, next: SharedText): FoldResult => {
  const { replica, fresh, stop } = folded;
  if (stop !== undefined || next.seq <= replica.seq) return folded;
  if (next.seq > replica.seq + 1) return { ...folded, stop: 'missing' };
  const shared = readShared(next);
  if (shared === undefined) return { ...folded, stop: 'unreadable' };
  return { replica: applyShared(replica, shared), fresh: [...fresh, shared] };
};

/** Applies pieces received from the server: complete events in seq order, removing this device's own
 *  events from pending as they come back. The server numbers events without gaps, so the replica
 *  applies only the event after the last it holds, and stops at one that is missing or that it cannot
 *  read. It never passes over an event (INV-PLN-025). */
export const foldPieces = (replica: Replica, pieces: readonly SharedPiece[]): FoldResult => {
  const { whole, waiting } = joinPieces(replica.waiting, pieces);
  return whole.reduce<FoldResult>(foldNext, { replica: { ...replica, waiting }, fresh: [] });
};

/** Returns the replica to go on from `confirmed`, a projection of the shared log's first events. */
export const rewindReplica = (replica: Replica, confirmed: Projection): Replica => ({
  ...replica,
  confirmed,
  seq: confirmed.step,
  waiting: [],
});

/** Applies pieces received from the server to the replica. */
export const receivePieces = (replica: Replica, pieces: readonly SharedPiece[]): Replica =>
  foldPieces(replica, pieces).replica;

const withoutStep = ({ step: _step, ...event }: PlannerEvent): NewEvent => event;

/** Splits one event into pieces to send. */
export const piecesOf = (device: string, event: PlannerEvent): readonly Piece[] =>
  toPieces(device, event.step, withoutStep(event));

/** Returns every pending event as pieces to send. Sending twice is safe: the server stores an event once. */
export const pendingPieces = (replica: Replica): readonly Piece[] =>
  replica.pending.flatMap((event) => piecesOf(replica.device, event));
