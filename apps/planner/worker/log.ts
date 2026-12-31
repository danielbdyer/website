// Computes the server's replies to device messages for one person's shared log (EPIC.md Phase 2), as
// functions over a small Store. The PlannerRoom (room.ts) keeps the Store in SQLite; the tests keep one
// in memory. The wire protocol is imported from src/sync/protocol.ts, not copied.
//
// A device sends hello with the last seq it holds and receives every shared event after it. It appends
// an event as pieces. Once all of an event's pieces have arrived, the server parses it as a planner
// event, gives it the next seq, and sends its pieces to every device of the person, the sender included.
// The sender treats its own event coming back as the acknowledgement. An event is never stored twice: if
// a device sends an event again, the server sends it back with its existing seq to that device only.
//
// A device that can't hold a socket open, such as the relay, sends its messages to the sync door
// (`POST /sync`) as a list, and receives its replies as a list.

import { z } from 'zod';
import type { PlannerEvent } from '../src/log/events';
import {
  groupByEvent,
  PIECE_CHARS,
  readEvent,
  toBatches,
  type ClientMessage,
  type Piece,
  type ServerMessage,
  type SharedPiece,
} from '../src/sync/protocol';
import { SNAPSHOT_EVERY, SNAPSHOT_VERSION, type Snapshot } from '../src/sync/snapshot';
import { coveredSteps } from '../src/sync/typing';

/** The maximum number of pieces in one event (32 MB of text). */
export const MOST_PIECES = 128;

/** Stores one person's pieces and complete events. */
export interface Store {
  /** Returns the last seq assigned, or 0. */
  readonly head: () => number;
  /** Returns the pieces of the shared events after seq `after`, ordered by seq, then by index: of every
   *  event, or of the first `most`. */
  readonly sharedAfter: (after: number, most?: number) => readonly SharedPiece[];
  /** Returns the stored pieces of one event, ordered by index, each with its seq if the event is shared. */
  readonly piecesOfEvent: (
    origin: string,
    originStep: number,
  ) => readonly (Piece & { seq?: number })[];
  /** Stores a piece. A piece already stored is left unchanged. */
  readonly storePiece: (piece: Piece) => void;
  /** Assigns a complete event the next seq and returns that seq. `covers` is the steps of the typing
   *  combined into it. */
  readonly assignSeq: (
    origin: string,
    originStep: number,
    count: number,
    covers: readonly number[],
  ) => number;
  /** Returns the origin steps of the events that may cover `originStep`: those whose first covered
   *  step is at or before it, and whose own is after. */
  readonly mayCover: (origin: string, originStep: number) => readonly number[];
  /** Returns the latest snapshot of this build's version. */
  readonly snapshot: () => Snapshot | undefined;
  /** Returns the seq of the latest snapshot of this build's version, or 0. */
  readonly snapshotSeq: () => number;
  /** Stores a snapshot in place of the last. */
  readonly saveSnapshot: (snapshot: Snapshot) => void;
  /** Deletes the pieces of a refused event. */
  readonly deleteEvent: (origin: string, originStep: number) => void;
}

/** A message from the server, addressed to the sender or to every device of the person. */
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
  z.object({
    type: z.literal('hello'),
    device: z.string().min(1),
    after: z.number().int().min(0),
    snapshots: z.number().optional(),
  }),
  z.object({ type: z.literal('append'), pieces: z.array(pieceShape) }),
]);

/** Leaves out `snapshots` when the device did not send it. */
const messageOf = (read: z.infer<typeof clientShape>): ClientMessage => {
  if (read.type === 'append') return read;
  const { snapshots, ...hello } = read;
  return snapshots === undefined ? hello : { ...hello, snapshots };
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** Parses a message from a device, or returns undefined if it is not valid. Pieces are fully checked
 *  later, with their event. */
export const readClientMessage = (data: string | ArrayBuffer): ClientMessage | undefined => {
  const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  const read = clientShape.safeParse(parseJson(text));
  return read.success ? messageOf(read.data) : undefined;
};

/** Parses the list of messages a request to the sync door carries, or returns undefined if the list is
 *  empty or any message is not valid. */
export const readClientMessages = (text: string): readonly ClientMessage[] | undefined => {
  const read = z.array(clientShape).min(1).safeParse(parseJson(text));
  return read.success ? read.data.map(messageOf) : undefined;
};

const keyOf = (piece: Piece) => `${piece.origin}\u0000${String(piece.originStep)}`;

const isCount = (count: number) => Number.isInteger(count) && count >= 1 && count <= MOST_PIECES;

/** Returns why an event's pieces cannot be assembled, or undefined if they can. */
const piecesError = (pieces: readonly Piece[]): string | undefined => {
  const counts = new Set(pieces.map((p) => p.count));
  const [count = 0] = counts;
  if (counts.size > 1) return 'The pieces of this event give different counts';
  if (!isCount(count)) return `An event must have 1 to ${String(MOST_PIECES)} pieces`;
  if (pieces.some((p) => !Number.isInteger(p.index) || p.index < 0 || p.index >= count))
    return 'A piece index is out of range';
  if (pieces.some((p) => p.text.length > PIECE_CHARS))
    return `A piece can hold at most ${String(PIECE_CHARS)} characters`;
  return undefined;
};

const textOf = (pieces: readonly Piece[]): string => pieces.map((p) => p.text).join('');

/** Parses an event's text, or returns why it is not a valid planner event. */
const parseEvent = (text: string, seq: number): PlannerEvent | { readonly error: string } => {
  try {
    return readEvent(text, seq);
  } catch (error) {
    return { error: (error instanceof Error ? error.message : String(error)).slice(0, 1000) };
  }
};

/** Returns the pieces of the shared event that covers this step, if one does. Two tabs of one device
 *  can each send the same typing, and the shorter run must not be applied after the longer one. */
const coveringPieces = (store: Store, origin: string, originStep: number): readonly SharedPiece[] =>
  store
    .mayCover(origin, originStep)
    .map((step) => sequencedPieces(store.piecesOfEvent(origin, step)))
    .find((pieces) => {
      const event = parseEvent(textOf(pieces), 1);
      return !('error' in event) && coveredSteps(event).includes(originStep);
    }) ?? [];

type Outcome =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'again'; readonly pieces: readonly SharedPiece[] }
  | { readonly kind: 'shared'; readonly pieces: readonly SharedPiece[] }
  | { readonly kind: 'refused'; readonly refusal: Reply };

const sequencedPieces = (pieces: readonly (Piece & { seq?: number })[]): readonly SharedPiece[] =>
  pieces.flatMap(({ seq, ...piece }) => (seq === undefined ? [] : [{ ...piece, seq }]));

/** Returns a `refused` reply for the device that sent the event. */
const refusal = (origin: string, originStep: number, reason: string): Reply => ({
  to: 'sender',
  message: { type: 'refused', origin, originStep, reason },
});

const refuse = (store: Store, origin: string, originStep: number, reason: string): Outcome => {
  store.deleteEvent(origin, originStep);
  return { kind: 'refused', refusal: refusal(origin, originStep, reason) };
};

/** Stores the arriving pieces of one event, and shares the event once all its pieces are stored. */
const receive = (store: Store, arrived: readonly Piece[]): Outcome => {
  const [first] = arrived;
  if (first === undefined) return { kind: 'waiting' };
  const { origin, originStep } = first;
  const before = store.piecesOfEvent(origin, originStep);
  const shared = sequencedPieces(before);
  const already = shared.length > 0 ? shared : coveringPieces(store, origin, originStep);
  if (already.length > 0) return { kind: 'again', pieces: already };
  const fault = piecesError([...before, ...arrived]);
  if (fault !== undefined) return refuse(store, origin, originStep, fault);
  arrived.forEach((piece) => {
    store.storePiece(piece);
  });
  const held = store.piecesOfEvent(origin, originStep);
  if (held.length < (held[0]?.count ?? 0)) return { kind: 'waiting' };
  const event = parseEvent(textOf(held), store.head() + 1);
  if ('error' in event) return refuse(store, origin, originStep, event.error);
  const seq = store.assignSeq(origin, originStep, held.length, coveredSteps(event));
  return {
    kind: 'shared',
    pieces: held.map(({ seq: _unshared, ...piece }) => ({ ...piece, seq })),
  };
};

const sharedTo = (to: Reply['to'], pieces: readonly SharedPiece[]): readonly Reply[] =>
  toBatches(pieces).map((batch) => ({ to, message: { type: 'shared', pieces: batch } }));

const piecesOf = (outcomes: readonly Outcome[], kind: 'again' | 'shared') =>
  outcomes.flatMap((outcome) => (outcome.kind === kind ? outcome.pieces : []));

const snapshotTo = (to: Reply['to'], { seq, parts }: Snapshot): readonly Reply[] =>
  parts.map((text, index) => ({
    to,
    message: { type: 'snapshot', seq, index, count: parts.length, text },
  }));

/** Replies to hello with the length of the shared log, then every shared event after the device's seq.
 *  A device that reads snapshots and is far behind the latest receives it, and the events after it. */
export const welcome = (store: Store, after: number, snapshots?: number): readonly Reply[] => {
  const reads = snapshots === SNAPSHOT_VERSION && store.snapshotSeq() - after >= SNAPSHOT_EVERY;
  const snapshot = reads ? store.snapshot() : undefined;
  return [
    { to: 'sender', message: { type: 'welcome', head: store.head() } },
    ...(snapshot === undefined ? [] : snapshotTo('sender', snapshot)),
    ...sharedTo('sender', store.sharedAfter(snapshot?.seq ?? after)),
  ];
};

/** Handles appended pieces. Refusals and repeated events go to the sender only; newly shared events
 *  go to every device. */
export const append = (store: Store, pieces: readonly Piece[]): readonly Reply[] => {
  const outcomes = groupByEvent(pieces).map((arrived) => receive(store, arrived));
  return [
    ...outcomes.flatMap((outcome) => (outcome.kind === 'refused' ? [outcome.refusal] : [])),
    ...sharedTo('sender', piecesOf(outcomes, 'again')),
    ...sharedTo('everyone', piecesOf(outcomes, 'shared')),
  ];
};

const refuseBeforeHello = (pieces: readonly Piece[]): readonly Reply[] =>
  [...new Map(pieces.map((piece) => [keyOf(piece), piece])).values()].map((piece) =>
    refusal(piece.origin, piece.originStep, 'Send hello before append'),
  );

/** Returns the replies to one message from a device, given whether that device has sent hello. */
export const answer = (
  store: Store,
  message: ClientMessage,
  greeted: boolean,
): readonly Reply[] => {
  switch (message.type) {
    case 'hello': {
      return welcome(store, message.after, message.snapshots);
    }
    case 'append': {
      return greeted ? append(store, message.pieces) : refuseBeforeHello(message.pieces);
    }
  }
};

/** Returns the replies to the messages of one request to the sync door, in order. A request is answered
 *  as a socket that opens, sends them and closes would be, so an append is taken only after a hello. */
export const answerEach = (store: Store, messages: readonly ClientMessage[]): readonly Reply[] =>
  messages.reduce<{ readonly greeted: boolean; readonly replies: readonly Reply[] }>(
    ({ greeted, replies }, message) => {
      const now = greeted || message.type === 'hello';
      return { greeted: now, replies: [...replies, ...answer(store, message, now)] };
    },
    { greeted: false, replies: [] },
  ).replies;

/** Returns the shared events after seq `after`, in order: every one, or the first `most`. From 0, every
 *  one is the full export (DECISIONS.md D-009). */
export const sharedEvents = (store: Store, after = 0, most?: number): readonly PlannerEvent[] =>
  groupByEvent(store.sharedAfter(after, most)).flatMap((pieces) => {
    const [first] = pieces;
    if (first === undefined) return [];
    const text = pieces
      .toSorted((a, b) => a.index - b.index)
      .map((piece) => piece.text)
      .join('');
    return [readEvent(text, first.seq)];
  });
