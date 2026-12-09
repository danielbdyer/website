// One device's share of the planner: the log the server has put in order (confirmed), and this
// device's own events the server hasn't sent back yet (pending), laid over it. What the person
// sees is the confirmed planner with the pending events applied on top, so typing never waits for
// the network. When the server sends an event back, it becomes confirmed in the server's order;
// once every device has heard everything, every device holds the projection of the same log, in
// the same order, and so the same planner (INV-PLN-004). Pure: the connection and the storage are
// elsewhere. Written here, so it meets the house's bar from birth.

import type { PlannerEvent, NewEvent } from '../log/events';
import { EMPTY, fold, project, type Projection } from '../log/project';
import { assemble, toPieces, type Piece, type SharedEvent, type SharedPiece } from './protocol';

export interface Replica {
  /** This device's name in the shared log. */
  readonly device: string;
  /** The shared log, folded through `seq`. */
  readonly confirmed: Projection;
  /** The last place in the shared log folded into `confirmed`; 0 before any. */
  readonly seq: number;
  /** This device's events the server hasn't sent back, in the order they were written. */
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

/** What the person sees: the confirmed planner, with this device's pending events on top. */
export const view = (replica: Replica): Projection => project(replica.pending, replica.confirmed);

/** An event this device just wrote, kept pending until the server sends it back. */
export const addPending = (replica: Replica, event: PlannerEvent): Replica => ({
  ...replica,
  pending: [...replica.pending, event],
});

/**
 * A device that has never shared, meeting a shared log that already holds a planner, takes that
 * planner as its own: what it wrote alone stays in its local log, unsent, and is not laid over a
 * planner it never saw. A device meeting an empty shared log sends what it has, seed first.
 */
export const joinSharedLog = (replica: Replica, head: number): Replica =>
  replica.seq === 0 && head > 0 ? { ...replica, pending: [] } : replica;

/** A replica as a device left it: the shared log folded through `confirmed.step`, and its own
 *  events the server hadn't sent back. */
export const resumeReplica = (
  device: string,
  confirmed: Projection,
  pending: readonly PlannerEvent[],
): Replica => ({ device, confirmed, seq: confirmed.step, pending, waiting: [] });

/** Pieces from the server, folded in: whole events in their order, this device's own coming back.
 *  `fresh` is what was folded, for the device to keep. */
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

/** Pieces from the server, folded in. */
export const receivePieces = (replica: Replica, pieces: readonly SharedPiece[]): Replica =>
  foldPieces(replica, pieces).replica;

const withoutStep = ({ step: _step, ...event }: PlannerEvent): NewEvent => event;

/** One event, as pieces to send. */
export const piecesOf = (device: string, event: PlannerEvent): readonly Piece[] =>
  toPieces(device, event.step, withoutStep(event));

/** Everything pending, as pieces to send. Sending twice is safe: the server keeps each event once. */
export const pendingPieces = (replica: Replica): readonly Piece[] =>
  replica.pending.flatMap((event) => piecesOf(replica.device, event));
