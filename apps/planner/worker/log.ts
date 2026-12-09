// The person's shared log, as the server keeps it (EPIC.md Phase 2): what the server answers a device,
// as functions over a small store. The Durable Object (room.ts) keeps the store in its SQLite; a test
// keeps one in memory. The wire protocol is the planner's own (src/sync/protocol.ts), read here, never
// copied. Written here, so it meets the house's bar from birth.
//
// A device says hello with the last place in the log it holds, and hears everything after it. It appends
// an event as pieces; once every piece of the event is in, the server reads it as a planner event, gives
// it the next place in the log, and sends its pieces back to every device of the person, the sender
// included, which reads its own event coming back as the acknowledgement. Nothing is ever kept twice: a
// device that sends again what it already sent hears the event's place again, and only it hears it.

import { z } from 'zod';
import type { PlannerEvent } from '../src/log/events';
import {
  PIECE_CHARS,
  readEvent,
  toBatches,
  type ClientMessage,
  type Piece,
  type ServerMessage,
  type SharedPiece,
} from '../src/sync/protocol';

/** The most pieces one event may be cut into: 32 MB of text, far past any planner yet. */
export const MOST_PIECES = 128;

/** What the server keeps for one person: the pieces it was sent, and the events made whole. */
export interface Store {
  /** How long the shared log is: the last place given, or 0. */
  readonly head: () => number;
  /** Every piece of every shared event after `after`, in order of place, then of index. */
  readonly sharedAfter: (after: number) => readonly SharedPiece[];
  /** The pieces held for one event, in order of index, each with its place if the event is shared. */
  readonly heldOf: (origin: string, originStep: number) => readonly (Piece & { seq?: number })[];
  /** Keep a piece; a piece already kept stays as it was. */
  readonly keep: (piece: Piece) => void;
  /** Give a whole event the next place in the log, and say which place it was. */
  readonly share: (origin: string, originStep: number, count: number) => number;
  /** Let go of the pieces of an event the server would not keep. */
  readonly forget: (origin: string, originStep: number) => void;
}

/** A message the server sends: to the device that spoke, or to every device of the person. */
export interface Reply {
  readonly to: 'sender' | 'everyone';
  readonly message: ServerMessage;
}

const pieceShape = z.object({
  origin: z.string().min(1),
  originStep: z.number().int().min(0),
  index: z.number(),
  count: z.number(),
  text: z.string(),
});

const clientShape = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), device: z.string().min(1), after: z.number().int().min(0) }),
  z.object({ type: z.literal('append'), pieces: z.array(pieceShape) }),
]);

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** A message from a device, or nothing if it isn't one. A piece is checked in full later, with its event. */
export const readClientMessage = (data: string | ArrayBuffer): ClientMessage | undefined => {
  const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  const read = clientShape.safeParse(parseJson(text));
  return read.success ? read.data : undefined;
};

const keyOf = (piece: Piece) => `${piece.origin}\u0000${String(piece.originStep)}`;

const isCount = (count: number) => Number.isInteger(count) && count >= 1 && count <= MOST_PIECES;

/** Pieces gathered by the event they belong to, in the order each event first appears. */
const byEvent = <P extends Piece>(pieces: readonly P[]): readonly (readonly P[])[] => [
  ...pieces
    .reduce(
      (events, piece) => events.set(keyOf(piece), [...(events.get(keyOf(piece)) ?? []), piece]),
      new Map<string, readonly P[]>(),
    )
    .values(),
];

/** Why an event's pieces can't be put together, or nothing if they can. */
const piecesError = (pieces: readonly Piece[]): string | undefined => {
  const counts = new Set(pieces.map((p) => p.count));
  const [count = 0] = counts;
  if (counts.size > 1) return 'its pieces disagree on how many there are';
  if (!isCount(count)) return `an event is cut into 1 to ${String(MOST_PIECES)} pieces`;
  if (pieces.some((p) => !Number.isInteger(p.index) || p.index < 0 || p.index >= count))
    return 'a piece has no place among its event’s pieces';
  if (pieces.some((p) => p.text.length > PIECE_CHARS))
    return `a piece holds at most ${String(PIECE_CHARS)} characters`;
  return undefined;
};

/** Why an event's text isn't a planner event, or nothing if it is. */
const eventError = (text: string, seq: number): string | undefined => {
  try {
    readEvent(text, seq);
    return undefined;
  } catch (error) {
    return (error instanceof Error ? error.message : String(error)).slice(0, 1000);
  }
};

type Outcome =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'again'; readonly pieces: readonly SharedPiece[] }
  | { readonly kind: 'shared'; readonly pieces: readonly SharedPiece[] }
  | { readonly kind: 'refused'; readonly refusal: Reply };

const sequencedPieces = (pieces: readonly (Piece & { seq?: number })[]): readonly SharedPiece[] =>
  pieces.flatMap(({ seq, ...piece }) => (seq === undefined ? [] : [{ ...piece, seq }]));

/** An event the server would not keep, told to the device that sent it. */
const refusal = (origin: string, originStep: number, reason: string): Reply => ({
  to: 'sender',
  message: { type: 'refused', origin, originStep, reason },
});

const refuse = (store: Store, origin: string, originStep: number, reason: string): Outcome => {
  store.forget(origin, originStep);
  return { kind: 'refused', refusal: refusal(origin, originStep, reason) };
};

/** The pieces of one event arriving: kept, and the event shared once it is whole. */
const receive = (store: Store, arrived: readonly Piece[]): Outcome => {
  const [first] = arrived;
  if (first === undefined) return { kind: 'waiting' };
  const { origin, originStep } = first;
  const before = store.heldOf(origin, originStep);
  const already = sequencedPieces(before);
  if (already.length > 0) return { kind: 'again', pieces: already };
  const fault = piecesError([...before, ...arrived]);
  if (fault !== undefined) return refuse(store, origin, originStep, fault);
  arrived.forEach((piece) => {
    store.keep(piece);
  });
  const held = store.heldOf(origin, originStep);
  if (held.length < (held[0]?.count ?? 0)) return { kind: 'waiting' };
  const unread = eventError(held.map((p) => p.text).join(''), store.head() + 1);
  if (unread !== undefined) return refuse(store, origin, originStep, unread);
  const seq = store.share(origin, originStep, held.length);
  return {
    kind: 'shared',
    pieces: held.map(({ seq: _unshared, ...piece }) => ({ ...piece, seq })),
  };
};

const sharedTo = (to: Reply['to'], pieces: readonly SharedPiece[]): readonly Reply[] =>
  toBatches(pieces).map((batch) => ({ to, message: { type: 'shared', pieces: batch } }));

const piecesOf = (outcomes: readonly Outcome[], kind: 'again' | 'shared') =>
  outcomes.flatMap((outcome) => (outcome.kind === kind ? outcome.pieces : []));

/** A device saying hello: how long the log is, then every shared event after the place it holds. */
export const welcome = (store: Store, after: number): readonly Reply[] => [
  { to: 'sender', message: { type: 'welcome', head: store.head() } },
  ...sharedTo('sender', store.sharedAfter(after)),
];

/** A device appending pieces: refusals and repeats to it alone, events newly shared to everyone. */
export const append = (store: Store, pieces: readonly Piece[]): readonly Reply[] => {
  const outcomes = byEvent(pieces).map((arrived) => receive(store, arrived));
  return [
    ...outcomes.flatMap((outcome) => (outcome.kind === 'refused' ? [outcome.refusal] : [])),
    ...sharedTo('sender', piecesOf(outcomes, 'again')),
    ...sharedTo('everyone', piecesOf(outcomes, 'shared')),
  ];
};

const refuseBeforeHello = (pieces: readonly Piece[]): readonly Reply[] =>
  [...new Map(pieces.map((piece) => [keyOf(piece), piece])).values()].map((piece) =>
    refusal(piece.origin, piece.originStep, 'a device says hello before it appends'),
  );

/** What the server answers one message from a device, given whether that device has said hello. */
export const answer = (
  store: Store,
  message: ClientMessage,
  greeted: boolean,
): readonly Reply[] => {
  switch (message.type) {
    case 'hello': {
      return welcome(store, message.after);
    }
    case 'append': {
      return greeted ? append(store, message.pieces) : refuseBeforeHello(message.pieces);
    }
  }
};

/** Returns the shared events after `after`, in order. From 0, this is the full export (DECISIONS.md D-009). */
export const sharedEvents = (store: Store, after = 0): readonly PlannerEvent[] =>
  byEvent(store.sharedAfter(after)).flatMap((pieces) => {
    const [first] = pieces;
    if (first === undefined) return [];
    const text = pieces
      .toSorted((a, b) => a.index - b.index)
      .map((piece) => piece.text)
      .join('');
    return [readEvent(text, first.seq)];
  });
