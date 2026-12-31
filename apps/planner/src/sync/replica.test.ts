import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { changedEvent, seededEvent, type PlannerEvent } from '../log/events';
import { diff } from '../log/ops';
import { toPieces, type Piece, type SharedPiece } from './protocol';
import {
  receivePieces,
  joinSharedLog,
  pendingPieces,
  createReplica,
  view,
  addPending,
  type Replica,
} from './replica';

/** A fake server, as the protocol describes it: each event stored once, in arrival order. */
interface Server {
  readonly log: readonly SharedPiece[];
}

const receive = (server: Server, pieces: readonly Piece[]): Server =>
  pieces.reduce<Server>((state, piece) => {
    const known = state.log.some(
      (p) => p.origin === piece.origin && p.originStep === piece.originStep,
    );
    const seq = (state.log.at(-1)?.seq ?? 0) + 1;
    return known ? state : { log: [...state.log, { ...piece, seq }] };
  }, server);

interface Device {
  readonly replica: Replica;
  readonly online: boolean;
  /** How many entries of the server's log this device has received. */
  readonly delivered: number;
  readonly step: number;
}

interface Block {
  readonly id: string;
  readonly text: string;
}
interface Doc {
  readonly week: { readonly mon: readonly Block[]; readonly tue: readonly Block[] };
}

const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 9, 0, n)).toISOString();
const who = { actor: 'author:danny' } as const;

/** One person's action on a device, drawn at random. */
type Action =
  | {
      readonly kind: 'add';
      readonly device: number;
      readonly day: 'mon' | 'tue';
      readonly at: number;
    }
  | { readonly kind: 'type'; readonly device: number; readonly pick: number; readonly text: string }
  | { readonly kind: 'remove'; readonly device: number; readonly pick: number }
  | { readonly kind: 'move'; readonly device: number; readonly pick: number; readonly to: number }
  | { readonly kind: 'toggle'; readonly device: number }
  | { readonly kind: 'hear'; readonly device: number; readonly count: number }
  | { readonly kind: 'send'; readonly device: number };

const device = fc.integer({ min: 0, max: 2 });
const action: fc.Arbitrary<Action> = fc.oneof(
  fc.record({
    kind: fc.constant('add' as const),
    device,
    day: fc.constantFrom('mon' as const, 'tue' as const),
    at: fc.nat(6),
  }),
  fc.record({
    kind: fc.constant('type' as const),
    device,
    pick: fc.nat(),
    text: fc.string({ maxLength: 5 }),
  }),
  fc.record({ kind: fc.constant('remove' as const), device, pick: fc.nat() }),
  fc.record({ kind: fc.constant('move' as const), device, pick: fc.nat(), to: fc.nat(6) }),
  fc.record({ kind: fc.constant('toggle' as const), device }),
  fc.record({ kind: fc.constant('hear' as const), device, count: fc.nat(5) }),
  fc.record({ kind: fc.constant('send' as const), device }),
);

const block = z.object({ id: z.string(), text: z.string() });
const docSchema = z.object({ week: z.object({ mon: z.array(block), tue: z.array(block) }) });
const docOf = (replica: Replica): Doc => docSchema.parse(view(replica).document);
const blocks = (doc: Doc) => [...doc.week.mon, ...doc.week.tue];

/** The person's edit on this device's view, as the store would make it. */
const editDocument = (doc: Doc, act: Action, fresh: string): Doc => {
  const all = blocks(doc);
  const target = all.length > 0 && 'pick' in act ? all[act.pick % all.length] : undefined;
  const onDays = (change: (list: readonly Block[]) => readonly Block[]) => ({
    week: { mon: change(doc.week.mon), tue: change(doc.week.tue) },
  });
  if (act.kind === 'add') {
    const list = doc.week[act.day];
    const index = act.at % (list.length + 1);
    const next = [...list.slice(0, index), { id: fresh, text: '' }, ...list.slice(index)];
    return { week: { ...doc.week, [act.day]: next } };
  }
  if (target === undefined) return doc;
  if (act.kind === 'type') {
    return onDays((list) =>
      list.map((b) => (b.id === target.id ? { ...b, text: b.text + act.text } : b)),
    );
  }
  if (act.kind === 'remove') return onDays((list) => list.filter((b) => b.id !== target.id));
  if (act.kind === 'move') {
    const rest = onDays((list) => list.filter((b) => b.id !== target.id));
    const index = act.to % (rest.week.mon.length + 1);
    return {
      week: {
        ...rest.week,
        mon: [...rest.week.mon.slice(0, index), target, ...rest.week.mon.slice(index)],
      },
    };
  }
  return doc;
};

interface World {
  readonly server: Server;
  readonly devices: readonly Device[];
}

const withDevice = (
  world: World,
  index: number,
  change: (d: Device) => Partial<Device>,
): World => ({
  ...world,
  devices: world.devices.map((d, i) => (i === index ? { ...d, ...change(d) } : d)),
});

const hear = (world: World, index: number, count: number): World => {
  const d = world.devices[index];
  if (!d?.online) return world;
  const upTo = Math.min(world.server.log.length, d.delivered + count);
  const pieces = world.server.log.slice(d.delivered, upTo);
  return withDevice(world, index, () => ({
    replica: receivePieces(d.replica, pieces),
    delivered: upTo,
  }));
};

const send = (world: World, index: number): World => {
  const d = world.devices[index];
  return !d?.online ? world : { ...world, server: receive(world.server, pendingPieces(d.replica)) };
};

const write = (world: World, index: number, act: Action): World => {
  const d = world.devices[index];
  if (d === undefined) return world;
  const before = docOf(d.replica);
  const after = editDocument(before, act, `d${String(index)}-${String(d.step)}`);
  const ops = diff(before, after);
  if (ops.length === 0) return world;
  const event: PlannerEvent = { ...changedEvent(who, at(d.step), ops), step: d.step + 1 };
  return withDevice(world, index, () => ({
    replica: addPending(d.replica, event),
    step: d.step + 1,
  }));
};

const step = (world: World, act: Action): World => {
  if (act.kind === 'hear') return hear(world, act.device, act.count);
  if (act.kind === 'send') return send(world, act.device);
  if (act.kind === 'toggle') return withDevice(world, act.device, (d) => ({ online: !d.online }));
  return write(world, act.device, act);
};

/** Brings every device back online and exchanges messages until nothing is left to send. */
const settle = (world: World): World => {
  const online: World = { ...world, devices: world.devices.map((d) => ({ ...d, online: true })) };
  const sent = online.devices.reduce<World>((w, _d, i) => send(w, i), online);
  return sent.devices.reduce<World>((w, _d, i) => hear(w, i, Number.MAX_SAFE_INTEGER), sent);
};

/** The first device seeds the planner and shares it; the others join and receive it. */
const start = (): World => {
  const seed: PlannerEvent = {
    ...seededEvent(who, at(0), { week: { mon: [{ id: 'm', text: 'Morning pages' }], tue: [] } }),
    step: 1,
  };
  const first: Device = {
    replica: addPending(createReplica('d0'), seed),
    online: true,
    delivered: 0,
    step: 1,
  };
  const server = receive({ log: [] }, pendingPieces(first.replica));
  const others = [1, 2].map(
    (n): Device => ({
      replica: joinSharedLog(createReplica(`d${String(n)}`), server.log.length),
      online: true,
      delivered: 0,
      step: 0,
    }),
  );
  return settle({ server, devices: [first, ...others] });
};

describe('replicas on several devices', () => {
  it('converge on the server’s planner, whatever the interleaving and whoever was offline', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
        const end = settle(actions.reduce(step, start()));
        // The server's planner: what a new device with no pending events receives.
        const server = view(receivePieces(createReplica('fresh'), end.server.log)).document;
        end.devices.forEach((d) => {
          expect(d.replica.pending).toEqual([]);
          expect(view(d.replica).document).toEqual(server);
        });
      }),
      { numRuns: 400 },
    );
  });

  it('loses nothing a device added, unless some device removed it', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
        const end = settle(actions.reduce(step, start()));
        const finalIds = new Set(
          blocks(docOf(end.devices[0]?.replica ?? createReplica('x'))).map((b) => b.id),
        );
        const removed = new Set(
          end.server.log.flatMap((p) => {
            const event = JSON.parse(p.text) as {
              payload?: { ops?: { op: string; id?: string }[] };
            };
            return (event.payload?.ops ?? []).flatMap((op) =>
              op.op === 'remove' && op.id !== undefined ? [op.id] : [],
            );
          }),
        );
        const added = end.server.log.flatMap((p) => {
          const event = JSON.parse(p.text) as { payload?: { ops?: { op: string; id?: string }[] } };
          return (event.payload?.ops ?? []).flatMap((op) =>
            op.op === 'insert' && op.id !== undefined ? [op.id] : [],
          );
        });
        added
          .filter((id) => !removed.has(id))
          .forEach((id) => {
            expect(finalIds.has(id)).toBe(true);
          });
      }),
      { numRuns: 400 },
    );
  });

  it('never passes over an event that is missing or that it cannot read (INV-PLN-025)', () => {
    const events = Array.from({ length: 12 }, (_, index) =>
      index === 0
        ? seededEvent(who, at(0), { count: 0 })
        : changedEvent(who, at(index), [{ op: 'set', path: ['count'], value: index }]),
    );
    const log = events.flatMap((event, index) =>
      toPieces('d0', index + 1, event).map((piece): SharedPiece => ({ ...piece, seq: index + 1 })),
    );
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: log.length }),
        fc.boolean(),
        fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 12, maxLength: 12 }),
        (bad, missing, sizes) => {
          const sent = log.flatMap((piece) => {
            if (piece.seq !== bad) return [piece];
            return missing ? [] : [{ ...piece, text: '{"kind":"planner.later"}' }];
          });
          const end = sizes.reduce(
            ({ replica, rest }, size) => ({
              replica: receivePieces(replica, rest.slice(0, size)),
              rest: rest.slice(size),
            }),
            { replica: createReplica('d1'), rest: sent },
          );
          expect(end.rest).toEqual([]);
          expect(end.replica.seq).toBe(bad - 1);
          expect(view(end.replica).document).toEqual(bad === 1 ? undefined : { count: bad - 2 });
        },
      ),
      { numRuns: 400 },
    );
  });

  it('shows typing at once, before the server has received it', () => {
    const world = start();
    const typed = write(world, 1, { kind: 'type', device: 1, pick: 0, text: '!' });
    expect(blocks(docOf(typed.devices[1]?.replica ?? createReplica('x')))[0]?.text).toBe(
      'Morning pages!',
    );
    expect(typed.server.log).toHaveLength(world.server.log.length);
  });
});
