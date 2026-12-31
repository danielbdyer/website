// The messages a device and the planner's server exchange (EPIC.md Phase 2). The server stores one shared
// log per person and gives each event its seq. Every device applies that log in seq order, so once each
// device has received every event, all of them hold the same planner.
//
// An event can be larger than one WebSocket message or one stored row allows (a planner used for years
// makes a seed of megabytes), so every event is sent as pieces of its JSON text and reassembled at the
// other end. Most events are one piece.

import { parsePlannerEvent, type PlannerEvent, type NewEvent } from '../log/events';

/** Part of one event's JSON text, as a device sends it, with its origin, origin step and index. */
export interface Piece {
  readonly origin: string;
  readonly originStep: number;
  readonly index: number;
  readonly count: number;
  readonly text: string;
}

/** A piece as the server sends it back, with the event's seq in the shared log. */
export interface SharedPiece extends Piece {
  readonly seq: number;
}

/** One reassembled event of the shared log, with its seq. */
export interface SharedEvent {
  readonly seq: number;
  readonly origin: string;
  readonly originStep: number;
  readonly event: PlannerEvent;
}

export type ClientMessage =
  /** Sent on connecting: the device id, and the last seq of the shared log it already holds. */
  | {
      readonly type: 'hello';
      readonly device: string;
      readonly after: number;
      /** The snapshot version this device reads (snapshot.ts). Without it, it is sent every event. */
      readonly snapshots?: number;
    }
  | { readonly type: 'append'; readonly pieces: readonly Piece[] };

export type ServerMessage =
  /** The reply to hello: the length of the shared log. Every event after `after` follows as pieces. */
  | { readonly type: 'welcome'; readonly head: number }
  /** One part of the server's snapshot, sent after welcome to a device that is far behind. The events
   *  after its seq follow. */
  | {
      readonly type: 'snapshot';
      readonly seq: number;
      readonly index: number;
      readonly count: number;
      readonly text: string;
    }
  | { readonly type: 'shared'; readonly pieces: readonly SharedPiece[] }
  /** An event the server will not store, with the reason. The device stops sending it. */
  | {
      readonly type: 'refused';
      readonly origin: string;
      readonly originStep: number;
      readonly reason: string;
    };

/** Maximum piece length in characters, well under the WebSocket message and stored row limits. */
export const PIECE_CHARS = 256 * 1024;
/** Maximum text per message, in characters. A message holds whole pieces only. */
export const MESSAGE_CHARS = 768 * 1024;

/** Cuts a text into parts of at most `size` characters. An empty text is one empty part. */
export const slices = (text: string, size: number): readonly string[] =>
  Array.from({ length: Math.max(1, Math.ceil(text.length / size)) }, (_, index) =>
    text.slice(index * size, (index + 1) * size),
  );

/** Splits one event into pieces small enough to send and to store. */
export const toPieces = (origin: string, originStep: number, event: NewEvent): readonly Piece[] => {
  const parts = slices(JSON.stringify(event), PIECE_CHARS);
  return parts.map((text, index) => ({ origin, originStep, index, count: parts.length, text }));
};

/** Groups pieces into messages that each stay under MESSAGE_CHARS. */
export const toBatches = <P extends Piece>(pieces: readonly P[]): readonly (readonly P[])[] =>
  pieces.reduce<readonly (readonly P[])[]>((batches, piece) => {
    const last = batches.at(-1);
    const size = (last ?? []).reduce((sum, p) => sum + p.text.length, 0);
    return last !== undefined && size + piece.text.length <= MESSAGE_CHARS
      ? [...batches.slice(0, -1), [...last, piece]]
      : [...batches, [piece]];
  }, []);

/** Parses an event's JSON text as a planner event with `seq` as its step; throws if it is not valid. */
export const readEvent = (text: string, seq: number): PlannerEvent =>
  parsePlannerEvent({ ...(JSON.parse(text) as object), step: seq });

const keyOf = (piece: Piece) => `${piece.origin}\u0000${String(piece.originStep)}`;

/** Groups pieces by event, in the order each event first appears. */
export const groupByEvent = <P extends Piece>(pieces: readonly P[]): readonly (readonly P[])[] => {
  const events = pieces.reduce(
    (known, piece) => known.set(keyOf(piece), [...(known.get(keyOf(piece)) ?? []), piece]),
    new Map<string, readonly P[]>(),
  );
  return [...events.values()];
};

/** One complete event of the shared log as JSON text, not yet parsed. */
export interface SharedText {
  readonly seq: number;
  readonly origin: string;
  readonly originStep: number;
  readonly text: string;
}

/** Joins pieces into the text of their events. Returns the complete events in seq order, and the
 *  pieces still waiting for the rest of their event. Pieces arrive in seq order; a repeated piece
 *  changes nothing. */
export const joinPieces = (
  waiting: readonly SharedPiece[],
  arrived: readonly SharedPiece[],
): { readonly whole: readonly SharedText[]; readonly waiting: readonly SharedPiece[] } => {
  const all = [...waiting, ...arrived];
  const complete = groupByEvent(all).flatMap((pieces) => {
    const [first] = pieces;
    return new Set(pieces.map((p) => p.index)).size === first?.count ? [{ first, pieces }] : [];
  });
  const done = new Set(complete.map(({ first }) => keyOf(first)));
  const whole = complete
    .map(({ first, pieces }) => {
      const ordered = [...new Map(pieces.map((p) => [p.index, p])).values()].toSorted(
        (a, b) => a.index - b.index,
      );
      return {
        seq: first.seq,
        origin: first.origin,
        originStep: first.originStep,
        text: ordered.map((p) => p.text).join(''),
      };
    })
    .toSorted((a, b) => a.seq - b.seq);
  return { whole, waiting: all.filter((p) => !done.has(keyOf(p))) };
};

/** Reassembles pieces into events, as joinPieces does. Throws if an event is not valid. */
export const assemble = (
  waiting: readonly SharedPiece[],
  arrived: readonly SharedPiece[],
): { readonly whole: readonly SharedEvent[]; readonly waiting: readonly SharedPiece[] } => {
  const joined = joinPieces(waiting, arrived);
  return {
    whole: joined.whole.map(({ text, ...shared }) => ({
      ...shared,
      event: readEvent(text, shared.seq),
    })),
    waiting: joined.waiting,
  };
};
