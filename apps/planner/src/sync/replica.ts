// One device's replica of the shared log: the confirmed events in the server's order, plus this
// device's pending events, which the server has not sent back yet. The planner shown is the confirmed
// planner with the pending events applied, so typing never waits for the network. When the server
// sends an event back, it becomes confirmed in the server's order. Once every device has received
// every event, every device holds the projection of the same log in the same order, and so the same
// planner (INV-PLN-004). Pure: the connection and the storage are in other modules.

import type { PlannerEvent, NewEvent } from '../log/events';
import { EMPTY, fold, project, type Projection } from '../log/project';
import { assemble, toPieces, type Piece, type SharedEvent, type SharedPiece } from './protocol';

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

/** Applies pieces received from the server: complete events in seq order, removing this device's
 *  own events from pending as they come back. `fresh` is the events applied, for the device to store. */
export const foldPieces = (
  replica: Replica,
  pieces: readonly SharedPiece[],
): { readonly replica: Replica; readonly fresh: readonly SharedEvent[] } => {
  const { whole, waiting } = assemble(replica.waiting, pieces);
  const fresh = whole.filter((shared) => shared.seq > replica.seq);
  const next = fresh.reduce<Replica>(
    (state, shared) => ({
      ...state,
      confirmed: fold(state.confirmed, { ...shared.event, step: shared.seq }),
      seq: shared.seq,
      pending:
        shared.origin === state.device
          ? state.pending.filter((event) => event.step !== shared.originStep)
          : state.pending,
    }),
    { ...replica, waiting },
  );
  return { replica: next, fresh };
};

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
