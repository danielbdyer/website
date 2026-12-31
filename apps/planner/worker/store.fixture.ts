// The server's storage for tests, in memory. The PlannerRoom keeps the same data in SQLite (sqlite.ts).

import type { Piece, SharedPiece } from '../src/sync/protocol';
import type { Snapshot } from '../src/sync/snapshot';
import type { Store } from './log';

interface StoredEvent {
  readonly seq: number;
  readonly origin: string;
  readonly originStep: number;
  readonly covers: readonly number[];
}

export const memoryStore = (): Store & { readonly text: () => string } => {
  const pieces = new Map<string, readonly Piece[]>();
  // A Map keeps the order events were added in, by seq.
  const events = new Map<number, StoredEvent>();
  const kept: { snapshot: Snapshot | undefined } = { snapshot: undefined };
  const seqOf = new Map<string, number>();
  const key = (origin: string, originStep: number) => `${origin}|${String(originStep)}`;
  const piecesOfEvent = (origin: string, originStep: number) => {
    const seq = seqOf.get(key(origin, originStep));
    return (pieces.get(key(origin, originStep)) ?? [])
      .toSorted((a, b) => a.index - b.index)
      .map((p) => (seq === undefined ? p : { ...p, seq }));
  };
  return {
    head: () => events.size,
    sharedAfter: (after, most = Infinity) =>
      [...events.values()]
        .slice(after, after + most)
        .flatMap((e) => piecesOfEvent(e.origin, e.originStep) as SharedPiece[]),
    piecesOfEvent,
    storePiece: (piece) => {
      const held = pieces.get(key(piece.origin, piece.originStep)) ?? [];
      if (held.some((p) => p.index === piece.index)) return;
      pieces.set(key(piece.origin, piece.originStep), [...held, piece]);
    },
    assignSeq: (origin, originStep, _count, covers) => {
      const seq = events.size + 1;
      events.set(seq, { seq, origin, originStep, covers });
      seqOf.set(key(origin, originStep), seq);
      return seq;
    },
    mayCover: (origin, originStep) =>
      [...events.values()].flatMap((e) =>
        e.origin === origin && e.originStep > originStep && Math.min(...e.covers) <= originStep
          ? [e.originStep]
          : [],
      ),
    snapshot: () => kept.snapshot,
    snapshotSeq: () => kept.snapshot?.seq ?? 0,
    saveSnapshot: (snapshot) => {
      kept.snapshot = snapshot;
    },
    deleteEvent: (origin, originStep) => {
      pieces.delete(key(origin, originStep));
    },
    text: () => [...pieces.values()].flatMap((held) => held.map((p) => p.text)).join(''),
  };
};
