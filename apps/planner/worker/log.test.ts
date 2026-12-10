import { describe, expect, it } from 'vitest';
import { authored, changedEvent, seededEvent } from '../src/log/events';
import {
  MESSAGE_CHARS,
  PIECE_CHARS,
  assemble,
  toPieces,
  type Piece,
  type ServerMessage,
  type SharedPiece,
} from '../src/sync/protocol';
import { eventsOf, exportOf } from '../src/fabric/export';
import { folderOf } from '../src/fabric/render';
import {
  answer,
  answerEach,
  append,
  readClientMessage,
  readClientMessages,
  sharedEvents,
  welcome,
  type Reply,
  type Store,
} from './log';

const AT = '2026-12-08T09:00:00.000Z';

/** An in-memory Store for tests. The PlannerRoom keeps the same data in SQLite. */
const memoryStore = (): Store => {
  const pieces = new Map<string, Piece>();
  const events: { seq: number; origin: string; originStep: number }[] = [];
  const key = (origin: string, originStep: number) => `${origin}|${String(originStep)}`;
  const piecesOfEvent = (origin: string, originStep: number) => {
    const seq = events.find((e) => e.origin === origin && e.originStep === originStep)?.seq;
    return [...pieces.values()]
      .filter((p) => p.origin === origin && p.originStep === originStep)
      .toSorted((a, b) => a.index - b.index)
      .map((p) => (seq === undefined ? p : { ...p, seq }));
  };
  return {
    head: () => events.at(-1)?.seq ?? 0,
    sharedAfter: (after) =>
      events
        .filter((e) => e.seq > after)
        .flatMap((e) => piecesOfEvent(e.origin, e.originStep) as SharedPiece[]),
    piecesOfEvent: piecesOfEvent,
    storePiece: (piece) => {
      const at = `${key(piece.origin, piece.originStep)}|${String(piece.index)}`;
      if (!pieces.has(at)) pieces.set(at, piece);
    },
    assignSeq: (origin, originStep) => {
      const seq = (events.at(-1)?.seq ?? 0) + 1;
      events.push({ seq, origin, originStep });
      return seq;
    },
    deleteEvent: (origin, originStep) => {
      [...pieces.entries()]
        .filter(([, p]) => p.origin === origin && p.originStep === originStep)
        .forEach(([at]) => pieces.delete(at));
    },
  };
};

const note = (text: string) =>
  changedEvent(authored, AT, [{ op: 'set', path: ['days', 'mon', 'note'], value: text }]);

const sharedPiecesIn = (replies: readonly Reply[], to?: Reply['to']): readonly SharedPiece[] =>
  replies.flatMap((r) =>
    r.message.type === 'shared' && (to === undefined || r.to === to) ? r.message.pieces : [],
  );

const messages = (replies: readonly Reply[]): readonly ServerMessage[] =>
  replies.map((r) => r.message);

describe('the shared log, as the server keeps it', () => {
  it('gives a whole event one place and sends it to everyone, the sender included', () => {
    const store = memoryStore();
    const replies = append(store, toPieces('phone', 1, note('a')));
    expect(replies.map((r) => r.to)).toEqual(['everyone']);
    const pieces = sharedPiecesIn(replies);
    expect(pieces.map((p) => p.seq)).toEqual([1]);
    expect(assemble([], pieces).whole[0]?.event.kind).toBe('planner.changed');
    expect(store.head()).toBe(1);
  });

  it('orders events from several devices into one log', () => {
    const store = memoryStore();
    append(store, toPieces('phone', 1, note('a')));
    append(store, toPieces('laptop', 1, note('b')));
    append(store, toPieces('phone', 2, note('c')));
    const { whole } = assemble([], store.sharedAfter(0));
    expect(whole.map((e) => [e.seq, e.origin, e.originStep])).toEqual([
      [1, 'phone', 1],
      [2, 'laptop', 1],
      [3, 'phone', 2],
    ]);
  });

  it('answers hello with the head, then replays only what comes after the place a device holds', () => {
    const store = memoryStore();
    ['a', 'b', 'c', 'd'].forEach((text, at) =>
      append(store, toPieces('phone', at + 1, note(text))),
    );
    const replies = welcome(store, 2);
    expect(replies[0]).toEqual({ to: 'sender', message: { type: 'welcome', head: 4 } });
    expect(sharedPiecesIn(replies).map((p) => p.seq)).toEqual([3, 4]);
    expect(replies.every((r) => r.to === 'sender')).toBe(true);
    expect(sharedPiecesIn(welcome(store, 4))).toEqual([]);
  });

  it('puts a big event together from its pieces, whatever order they come in, and round-trips it', () => {
    const store = memoryStore();
    const document = { weeks: 'x'.repeat(PIECE_CHARS * 2 + 1234) };
    const pieces = toPieces('laptop', 7, seededEvent(authored, AT, document));
    expect(pieces).toHaveLength(3);
    const [first, second, third] = pieces as [Piece, Piece, Piece];
    expect(append(store, [third])).toEqual([]);
    expect(append(store, [first])).toEqual([]);
    expect(store.head()).toBe(0);
    const shared = sharedPiecesIn(append(store, [second]), 'everyone');
    expect(shared.map((p) => [p.index, p.seq])).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
    const event = assemble([], shared).whole[0]?.event;
    expect(event?.kind === 'planner.seeded' ? event.payload.document : undefined).toEqual(document);
  });

  it('keeps a repeated piece once', () => {
    const store = memoryStore();
    const [first, second] = toPieces(
      'laptop',
      1,
      seededEvent(authored, AT, { x: 'y'.repeat(PIECE_CHARS) }),
    ) as [Piece, Piece];
    append(store, [first, first]);
    append(store, [first]);
    expect(sharedPiecesIn(append(store, [second, second, first])).map((p) => p.seq)).toEqual([
      1, 1,
    ]);
    expect(store.head()).toBe(1);
  });

  it('never shares an event twice: sent again, it comes back in its old place, to the sender only', () => {
    const store = memoryStore();
    append(store, toPieces('phone', 1, note('a')));
    append(store, toPieces('laptop', 1, note('b')));
    const again = append(store, toPieces('phone', 1, note('a')));
    expect(again.map((r) => r.to)).toEqual(['sender']);
    expect(sharedPiecesIn(again).map((p) => [p.origin, p.seq])).toEqual([['phone', 1]]);
    expect(store.head()).toBe(2);
    const onePieceAgain = append(store, toPieces('laptop', 1, note('b')).slice(0, 1));
    expect(sharedPiecesIn(onePieceAgain, 'sender').map((p) => p.seq)).toEqual([2]);
  });

  it('answers a mix in one message: repeats to the sender, new events to everyone', () => {
    const store = memoryStore();
    append(store, toPieces('phone', 1, note('a')));
    const replies = append(store, [
      ...toPieces('phone', 1, note('a')),
      ...toPieces('phone', 2, note('b')),
      ...toPieces('phone', 3, note('c')),
    ]);
    expect(sharedPiecesIn(replies, 'sender').map((p) => p.seq)).toEqual([1]);
    expect(sharedPiecesIn(replies, 'everyone').map((p) => p.seq)).toEqual([2, 3]);
  });

  it('refuses an event that is not a planner event, to the sender only, and keeps nothing of it', () => {
    const store = memoryStore();
    const bad = { ...note('a'), kind: 'planner.vanished' } as unknown as ReturnType<typeof note>;
    const replies = append(store, toPieces('phone', 1, bad));
    expect(replies).toHaveLength(1);
    expect(replies[0]?.to).toBe('sender');
    expect(replies[0]?.message).toMatchObject({ type: 'refused', origin: 'phone', originStep: 1 });
    expect(store.head()).toBe(0);
    expect(store.piecesOfEvent('phone', 1)).toEqual([]);
    expect(
      sharedPiecesIn(append(store, toPieces('phone', 2, note('b')))).map((p) => p.seq),
    ).toEqual([1]);
  });

  it('refuses an agent event without a because (INV-FAB-011)', () => {
    const store = memoryStore();
    const replies = append(
      store,
      toPieces('phone', 1, note('a')).map((p) => ({
        ...p,
        text: p.text.replace('"author:danny"', '"agent:claude"'),
      })),
    );
    expect(messages(replies)[0]).toMatchObject({ type: 'refused' });
  });

  it('refuses pieces that do not fit together, and text that is not JSON', () => {
    const store = memoryStore();
    const piece: Piece = { origin: 'phone', originStep: 1, index: 0, count: 2, text: '{' };
    expect(messages(append(store, [{ ...piece, index: 2 }]))[0]).toMatchObject({ type: 'refused' });
    expect(messages(append(store, [piece, { ...piece, index: 1, count: 3 }]))[0]).toMatchObject({
      type: 'refused',
    });
    expect(messages(append(store, [{ ...piece, count: 1 }]))[0]).toMatchObject({ type: 'refused' });
    expect(messages(append(store, [{ ...piece, count: 0 }]))[0]).toMatchObject({ type: 'refused' });
    expect(
      messages(append(store, [{ ...piece, count: 1, text: 'x'.repeat(PIECE_CHARS + 1) }]))[0],
    ).toMatchObject({ type: 'refused' });
    expect(store.head()).toBe(0);
  });

  it('keeps every message under MESSAGE_CHARS, however long the replay', () => {
    const store = memoryStore();
    const big = (n: number) => seededEvent(authored, AT, { n, text: 'z'.repeat(PIECE_CHARS * 2) });
    [1, 2, 3].forEach((n) => append(store, toPieces('laptop', n, big(n))));
    Array.from({ length: 50 }, (_, n) => append(store, toPieces('phone', n + 1, note(String(n)))));
    const replies = welcome(store, 0);
    const shared = replies.flatMap((r) => (r.message.type === 'shared' ? [r.message.pieces] : []));
    expect(shared.length).toBeGreaterThan(1);
    shared.forEach((batch) => {
      expect(batch.reduce((sum, p) => sum + p.text.length, 0)).toBeLessThanOrEqual(MESSAGE_CHARS);
    });
    expect(assemble([], shared.flat()).whole.map((e) => e.seq)).toEqual(
      Array.from({ length: 53 }, (_, n) => n + 1),
    );
  });

  it('refuses appends from a device that has not said hello', () => {
    const store = memoryStore();
    const replies = answer(
      store,
      { type: 'append', pieces: toPieces('phone', 1, note('a')) },
      false,
    );
    expect(messages(replies)).toEqual([
      {
        type: 'refused',
        origin: 'phone',
        originStep: 1,
        reason: 'Send hello before append',
      },
    ]);
    expect(store.head()).toBe(0);
  });
});

describe('the sync door, for a device that sends a request', () => {
  it('answers a request as a socket that opens, sends its messages and closes', () => {
    const store = memoryStore();
    append(store, toPieces('phone', 1, note('a')));
    const replies = answerEach(store, [
      { type: 'hello', device: 'relay', after: 0 },
      { type: 'append', pieces: toPieces('relay', 1, note('b')) },
    ]);
    expect(replies.map((r) => [r.to, r.message.type])).toEqual([
      ['sender', 'welcome'],
      ['sender', 'shared'],
      ['everyone', 'shared'],
    ]);
    expect(sharedPiecesIn(replies).map((p) => [p.seq, p.origin])).toEqual([
      [1, 'phone'],
      [2, 'relay'],
    ]);
  });

  it('takes an append only after a hello, and an event sent again keeps its place', () => {
    const store = memoryStore();
    const event = { type: 'append', pieces: toPieces('relay', 1, note('a')) } as const;
    const hello = { type: 'hello', device: 'relay', after: 0 } as const;
    expect(messages(answerEach(store, [event])).map((m) => m.type)).toEqual(['refused']);
    expect(store.head()).toBe(0);
    answerEach(store, [hello, event]);
    const again = answerEach(store, [hello, event]);
    expect(again.map((r) => r.to)).toEqual(['sender', 'sender', 'sender']);
    expect(store.head()).toBe(1);
  });

  it('reads a list of messages, and nothing from an empty list or one with a bad message', () => {
    const hello = { type: 'hello', device: 'relay', after: 0 };
    expect(readClientMessages(JSON.stringify([hello]))).toEqual([hello]);
    expect(readClientMessages('[]')).toBeUndefined();
    expect(readClientMessages(JSON.stringify(hello))).toBeUndefined();
    expect(readClientMessages(JSON.stringify([hello, { type: 'goodbye' }]))).toBeUndefined();
    expect(readClientMessages('not json')).toBeUndefined();
  });
});

describe('reading what a device sends', () => {
  it('reads hello and append, as text or bytes', () => {
    expect(readClientMessage('{"type":"hello","device":"phone","after":3}')).toEqual({
      type: 'hello',
      device: 'phone',
      after: 3,
    });
    const append = JSON.stringify({ type: 'append', pieces: toPieces('phone', 1, note('a')) });
    expect(readClientMessage(new TextEncoder().encode(append).buffer)?.type).toBe('append');
  });

  it('reads nothing from what is not a planner message', () => {
    expect(readClientMessage('not json')).toBeUndefined();
    expect(readClientMessage('{"type":"hello","device":"phone","after":-1}')).toBeUndefined();
    expect(readClientMessage('{"type":"goodbye"}')).toBeUndefined();
    expect(readClientMessage('{"type":"append","pieces":[{"origin":"p"}]}')).toBeUndefined();
  });
});

describe('the log, exported for the fabric', () => {
  it('carries every event whole, in the order of the log, and holds no key', () => {
    const store = memoryStore();
    const planner = {
      week: {
        id: 'w',
        start: '2026-12-07',
        days: { mon: [{ id: 'b', type: 'todo', text: 'tea' }] },
      },
      lists: [],
      settings: { anthropicKey: 'sk-never', look: 'house' },
      padding: 'x'.repeat(PIECE_CHARS * 2),
    };
    append(store, toPieces('laptop', 1, seededEvent(authored, AT, planner)));
    append(store, toPieces('phone', 1, note('a')));
    const wire = JSON.stringify(exportOf(sharedEvents(store), AT));
    const events = eventsOf(JSON.parse(wire));
    expect(events.map((event) => [event.step, event.kind])).toEqual([
      [1, 'planner.seeded'],
      [2, 'planner.changed'],
    ]);
    expect(wire).not.toContain('sk-never');
    expect(folderOf(events).get('weeks/2026-12-07.md')).toContain('- [ ] tea');
  });

  it('is empty for a person who has written nothing yet', () => {
    expect(sharedEvents(memoryStore())).toEqual([]);
  });
});
