// What a device and the planner's server say to each other (EPIC.md Phase 2). The server keeps one log
// per person and gives each event its place in it, a sequence number; every device folds that log in that
// order, so once each has heard everything, each holds the same planner. Written here, so it meets the
// house's bar from birth.
//
// An event can outgrow what one WebSocket message or one stored row may hold (a planner kept for years is
// a seed of megabytes), so every event travels as pieces of its JSON text, and is put together again at the
// other end. Most events are one piece.

import { parsePlannerEvent, type PlannerEvent, type Unstepped } from '../log/events';

/** A piece of one event's JSON text, as a device sends it: which device, which of its steps, which part. */
export interface Piece {
  readonly origin: string;
  readonly originStep: number;
  readonly index: number;
  readonly count: number;
  readonly text: string;
}

/** A piece as the server sends it back: the same, with the event's place in the shared log. */
export interface SharedPiece extends Piece {
  readonly seq: number;
}

/** One event of the shared log, put together, in its place. */
export interface Shared {
  readonly seq: number;
  readonly origin: string;
  readonly originStep: number;
  readonly event: PlannerEvent;
}

export type ClientMessage =
  /** Sent on connecting: this device, and the last place in the shared log it already holds. */
  | { readonly type: 'hello'; readonly device: string; readonly after: number }
  | { readonly type: 'append'; readonly pieces: readonly Piece[] };

export type ServerMessage =
  /** The answer to hello: how long the shared log is. Everything after `after` follows as pieces. */
  | { readonly type: 'welcome'; readonly head: number }
  | { readonly type: 'shared'; readonly pieces: readonly SharedPiece[] }
  /** An event the server would not keep, and why; the device keeps it locally and stops sending it. */
  | {
      readonly type: 'refused';
      readonly origin: string;
      readonly originStep: number;
      readonly reason: string;
    };

/** The longest piece of text, in characters: well under a WebSocket message and a stored row. */
export const PIECE_CHARS = 256 * 1024;
/** The most text one message carries, in characters; a message holds whole pieces only. */
export const MESSAGE_CHARS = 768 * 1024;

const slices = (text: string, size: number): readonly string[] =>
  text.length <= size ? [text] : [text.slice(0, size), ...slices(text.slice(size), size)];

/** One event, cut into pieces small enough to send and to store. */
export const toPieces = (
  origin: string,
  originStep: number,
  event: Unstepped,
): readonly Piece[] => {
  const parts = slices(JSON.stringify(event), PIECE_CHARS);
  return parts.map((text, index) => ({ origin, originStep, index, count: parts.length, text }));
};

/** Pieces, gathered into messages that each stay under MESSAGE_CHARS (a lone big piece goes alone). */
export const toBatches = <P extends Piece>(pieces: readonly P[]): readonly (readonly P[])[] =>
  pieces.reduce<readonly (readonly P[])[]>((batches, piece) => {
    const last = batches.at(-1);
    const size = (last ?? []).reduce((sum, p) => sum + p.text.length, 0);
    return last !== undefined && size + piece.text.length <= MESSAGE_CHARS
      ? [...batches.slice(0, -1), [...last, piece]]
      : [...batches, [piece]];
  }, []);

/** An event's JSON text, read as a planner event at its place in the shared log; throws if it isn't one. */
export const readEvent = (text: string, seq: number): PlannerEvent =>
  parsePlannerEvent({ ...(JSON.parse(text) as object), step: seq });

const keyOf = (piece: Piece) => `${piece.origin}\u0000${String(piece.originStep)}`;

/** Pieces put together: the events now whole, in the order of the shared log, and the pieces still
 *  waiting for the rest of their event. Pieces arrive in order of seq; a repeated piece changes nothing. */
export const assemble = (
  waiting: readonly SharedPiece[],
  arrived: readonly SharedPiece[],
): { readonly whole: readonly Shared[]; readonly waiting: readonly SharedPiece[] } => {
  const all = [...waiting, ...arrived];
  const byEvent = [...new Set(all.map(keyOf))].map((key) => all.filter((p) => keyOf(p) === key));
  const complete = byEvent.flatMap((pieces) => {
    const [first] = pieces;
    return new Set(pieces.map((p) => p.index)).size === first?.count ? [{ first, pieces }] : [];
  });
  const done = new Set(complete.map(({ first }) => keyOf(first)));
  const whole = complete
    .map(({ first, pieces }) => {
      const ordered = [...new Map(pieces.map((p) => [p.index, p])).values()].toSorted(
        (a, b) => a.index - b.index,
      );
      const text = ordered.map((p) => p.text).join('');
      return {
        seq: first.seq,
        origin: first.origin,
        originStep: first.originStep,
        event: readEvent(text, first.seq),
      };
    })
    .toSorted((a, b) => a.seq - b.seq);
  return { whole, waiting: all.filter((p) => !done.has(keyOf(p))) };
};
