import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { answer, type Store } from '../../worker/log';
import { logAdapter } from '../log/adapter';
import { openLog } from '../log/idb';
import { project } from '../log/project';
import type { AppData } from '../types';
import { syncClient, type SyncStatus } from './client';
import type { Connection, Listener } from './connection';
import { assemble, type ClientMessage, type Piece, type ServerMessage } from './protocol';

/** The server's storage, in memory, standing in for the PlannerRoom's SQLite. */
const memoryStore = (): Store & { readonly text: () => string } => {
  const stored: {
    pieces: readonly Piece[];
    events: readonly { seq: number; origin: string; originStep: number }[];
  } = { pieces: [], events: [] };
  const same =
    (origin: string, originStep: number) => (p: { origin: string; originStep: number }) =>
      p.origin === origin && p.originStep === originStep;
  const piecesOfEvent = (origin: string, originStep: number) => {
    const seq = stored.events.find(same(origin, originStep))?.seq;
    return stored.pieces
      .filter(same(origin, originStep))
      .toSorted((a, b) => a.index - b.index)
      .map((p) => (seq === undefined ? p : { ...p, seq }));
  };
  return {
    head: () => stored.events.at(-1)?.seq ?? 0,
    sharedAfter: (after) =>
      stored.events
        .filter((e) => e.seq > after)
        .flatMap((e) =>
          piecesOfEvent(e.origin, e.originStep).flatMap((p) => ('seq' in p ? [p] : [])),
        ),
    piecesOfEvent: piecesOfEvent,
    storePiece: (piece) => {
      const known = stored.pieces.some(
        (p) => same(piece.origin, piece.originStep)(p) && p.index === piece.index,
      );
      if (!known) stored.pieces = [...stored.pieces, piece];
    },
    assignSeq: (origin, originStep) => {
      const seq = (stored.events.at(-1)?.seq ?? 0) + 1;
      stored.events = [...stored.events, { seq, origin, originStep }];
      return seq;
    },
    deleteEvent: (origin, originStep) => {
      stored.pieces = stored.pieces.filter((p) => !same(origin, originStep)(p));
    },
    text: () => stored.pieces.map((p) => p.text).join(''),
  };
};

interface Line {
  readonly listener: Listener;
  greeted: boolean;
  open: boolean;
}

/** A fake server, with one connection per device that a test can drop and restore. */
const theServer = () => {
  const store = memoryStore();
  /** Changes a reply on its way to a device, or drops it by returning undefined. */
  const transit: { change: (reply: ServerMessage, line: Line) => ServerMessage | undefined } = {
    change: (reply) => reply,
  };
  const all: { lines: readonly Line[] } = { lines: [] };
  const deliver = (line: Line, message: ClientMessage) => {
    const replies = answer(store, message, line.greeted);
    if (message.type === 'hello') line.greeted = true;
    replies.forEach(({ to, message: reply }) => {
      const targets = to === 'sender' ? [line] : all.lines.filter((l) => l.open && l.greeted);
      targets.forEach((target) => {
        setTimeout(() => {
          const arrived = transit.change(reply, target);
          if (target.open && arrived !== undefined) target.listener.heard(arrived);
        }, 1);
      });
    });
  };
  const connect = (listener: Listener, open: boolean): Connection & { readonly line: Line } => {
    const line: Line = { listener, greeted: false, open };
    all.lines = [...all.lines, line];
    setTimeout(() => {
      if (line.open) listener.opened();
    }, 1);
    return {
      line,
      send: (message) => {
        if (line.open) setTimeout(() => deliver(line, message), 1);
      },
      close: () => {
        line.open = false;
      },
    };
  };
  return { store, connect, transit };
};

const planner = (mon: readonly { id: string; text: string }[], settings = {}): AppData =>
  ({
    version: 1,
    updatedAt: 1,
    week: { days: { mon } },
    archive: [],
    lists: [],
    settings: { accent: 'iris', theme: 'system', ...settings },
  }) as unknown as AppData;

const monOf = (data: AppData | null | undefined) =>
  (data?.week.days.mon ?? []).map((block) => block.text);

/** One device: its own browser storage, its own planner and a connection to the server. */
const aDevice = (
  server: ReturnType<typeof theServer>,
  name: string,
  factory = new IDBFactory(),
  online = true,
) => {
  const seen: {
    last: AppData | undefined;
    line: (Connection & { line: Line }) | undefined;
    status: SyncStatus | undefined;
  } = { last: undefined, line: undefined, status: undefined };
  const storage = logAdapter(openLog('planner', factory), {
    sync: syncClient({
      newDevice: () => name,
      onStatus: (status) => {
        seen.status = status;
      },
      connect: (listener) => {
        seen.line = server.connect(listener, online);
        return seen.line;
      },
    }),
    onRemote: (data) => {
      seen.last = data;
    },
  });
  return { storage, seen, factory };
};

describe('sync between two devices through the server', () => {
  it('a new device uses the planner on the server and does not apply its empty one over it', async () => {
    const server = theServer();
    const laptop = aDevice(server, 'laptop');
    expect(await laptop.storage.load()).toBeNull();
    await laptop.storage.save(planner([{ id: 'a', text: 'Morning pages' }]));
    await vi.waitFor(() => {
      expect(server.store.head()).toBe(1);
    });

    const phone = aDevice(server, 'phone');
    expect(await phone.storage.load()).toBeNull();
    await phone.storage.save(planner([]));
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['Morning pages']);
    });
    expect(server.store.head()).toBe(1);
  });

  it('keeps what each device wrote while one was offline, and both end with the same planner', async () => {
    const server = theServer();
    const laptop = aDevice(server, 'laptop');
    await laptop.storage.load();
    const start = planner([{ id: 'a', text: 'Morning pages' }]);
    await laptop.storage.save(start);
    const phone = aDevice(server, 'phone');
    await phone.storage.load();
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['Morning pages']);
    });

    // The phone goes offline, and both keep writing.
    const phoneLine = phone.seen.line?.line;
    if (phoneLine !== undefined) phoneLine.open = false;
    const fromPhone = phone.seen.last ?? start;
    await phone.storage.save({
      ...fromPhone,
      week: {
        ...fromPhone.week,
        days: {
          ...fromPhone.week.days,
          mon: [...fromPhone.week.days.mon, { id: 'p', type: 'todo', text: 'Call Mom' }],
        },
      },
    });
    await laptop.storage.save(
      planner([
        { id: 'l', text: 'Walk by the water' },
        { id: 'a', text: 'Morning pages' },
      ]),
    );

    // Back online: a new connection and a new hello.
    if (phoneLine !== undefined) phoneLine.open = true;
    phoneLine?.listener.opened();
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['Walk by the water', 'Morning pages', 'Call Mom']);
      expect(monOf(laptop.seen.last)).toEqual(['Walk by the water', 'Morning pages', 'Call Mom']);
    });
  });

  it("never sends a device's secrets, and still shows them on that device", async () => {
    const server = theServer();
    const laptop = aDevice(server, 'laptop');
    await laptop.storage.load();
    await laptop.storage.save(planner([], { geminiKey: 'sk-laptop-only' }));
    await laptop.storage.save(planner([{ id: 'a', text: 'x' }], { geminiKey: 'sk-laptop-only' }));
    await vi.waitFor(() => {
      expect(server.store.head()).toBe(2);
    });
    expect(server.store.text()).not.toContain('sk-laptop-only');

    const phone = aDevice(server, 'phone');
    await phone.storage.load();
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['x']);
    });
    expect(phone.seen.last?.settings.geminiKey).toBeUndefined();

    // The laptop, opened again, shows the shared planner with its own key added back.
    const again = aDevice(server, 'laptop', laptop.factory);
    const reopened = await again.storage.load();
    expect(reopened?.settings.geminiKey).toBe('sk-laptop-only');
  });

  it('opens offline with its confirmed and pending events, and sends pending ones once online', async () => {
    const server = theServer();
    const laptop = aDevice(server, 'laptop');
    await laptop.storage.load();
    await laptop.storage.save(planner([{ id: 'a', text: 'Morning pages' }]));
    await vi.waitFor(() => {
      expect(server.store.head()).toBe(1);
    });
    const line = laptop.seen.line?.line;
    if (line !== undefined) line.open = false;
    await laptop.storage.save(planner([{ id: 'a', text: 'Morning pages, then tea' }]));

    // The tab closes and opens again, still offline.
    const reopened = aDevice(server, 'laptop', laptop.factory, false);
    expect(monOf(await reopened.storage.load())).toEqual(['Morning pages, then tea']);

    // Online again, on the real server: only its pending events are sent.
    const back = aDevice(server, 'laptop', laptop.factory);
    await back.storage.load();
    await vi.waitFor(() => {
      expect(server.store.head()).toBe(2);
    });
    const phone = aDevice(server, 'phone');
    await phone.storage.load();
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['Morning pages, then tea']);
    });
  });
});

/** Two devices that both show `Morning pages`. */
const twoDevices = async () => {
  const server = theServer();
  const laptop = aDevice(server, 'laptop');
  await laptop.storage.load();
  await laptop.storage.save(planner([{ id: 'a', text: 'Morning pages' }]));
  const phone = aDevice(server, 'phone');
  await phone.storage.load();
  await vi.waitFor(() => {
    expect(monOf(phone.seen.last)).toEqual(['Morning pages']);
  });
  return { server, laptop, phone };
};

const first = { id: 'a', text: 'Morning pages' };
const walk = { id: 'b', text: 'Walk' };
const tea = { id: 'c', text: 'Tea' };

/** Makes the server's event `seq` one of a kind this build does not know. */
const withUnknownKind = (seq: number) => (reply: ServerMessage) =>
  reply.type === 'shared'
    ? {
        ...reply,
        pieces: reply.pieces.map((piece) =>
          piece.seq === seq
            ? { ...piece, text: piece.text.replace('planner.changed', 'planner.later') }
            : piece,
        ),
      }
    : reply;

describe('a device that misses or cannot read an event', () => {
  it('stops at an event it cannot read, and catches up once it is refreshed', async () => {
    const { server, laptop, phone } = await twoDevices();
    const readable = server.transit.change;
    server.transit.change = (reply, line) =>
      line === phone.seen.line?.line ? withUnknownKind(2)(reply) : reply;
    await laptop.storage.save(planner([first, walk]));
    await laptop.storage.save(planner([first, walk, tea]));
    await vi.waitFor(() => {
      expect(phone.seen.status?.state).toBe('outdated');
    });
    expect(monOf(phone.seen.last)).toEqual(['Morning pages']);
    expect(phone.seen.line?.line.open).toBe(false);

    // What is written after it stops stays on the device, and is sent after the refresh.
    const shown = phone.seen.last ?? planner([]);
    await phone.storage.save({ ...shown, lists: [{ id: 'l' }] } as unknown as AppData);
    expect(server.store.head()).toBe(3);

    server.transit.change = readable;
    const refreshed = aDevice(server, 'phone', phone.factory);
    await refreshed.storage.load();
    await vi.waitFor(() => {
      expect(monOf(refreshed.seen.last)).toEqual(['Morning pages', 'Walk', 'Tea']);
      expect(refreshed.seen.status).toMatchObject({ state: 'on', unsent: 0 });
      expect(laptop.seen.last?.lists).toHaveLength(1);
    });
  });

  it('asks for the events it missed when a message is lost', async () => {
    const { server, laptop, phone } = await twoDevices();
    const lost = { count: 0 };
    server.transit.change = (reply, line) => {
      const drop =
        line === phone.seen.line?.line &&
        reply.type === 'shared' &&
        reply.pieces.some((piece) => piece.seq === 2) &&
        lost.count === 0;
      if (drop) lost.count = 1;
      return drop ? undefined : reply;
    };
    await laptop.storage.save(planner([first, walk]));
    await laptop.storage.save(planner([first, walk, tea]));
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['Morning pages', 'Walk', 'Tea']);
    });
    expect(lost.count).toBe(1);
    expect(phone.seen.status?.state).toBe('on');
  });

  it('stops, and does not ask forever, when the missed event never arrives', async () => {
    const { server, laptop, phone } = await twoDevices();
    server.transit.change = (reply, line) =>
      line === phone.seen.line?.line && reply.type === 'shared'
        ? { ...reply, pieces: reply.pieces.filter((piece) => piece.seq !== 2) }
        : reply;
    await laptop.storage.save(planner([first, walk]));
    await laptop.storage.save(planner([first, walk, tea]));
    await vi.waitFor(() => {
      expect(phone.seen.status?.state).toBe('outdated');
    });
    expect(monOf(phone.seen.last)).toEqual(['Morning pages']);
  });

  it('repairs a planner that an earlier build stored with an event missing', async () => {
    const { server, laptop, phone } = await twoDevices();
    phone.seen.line?.close();
    await laptop.storage.save(planner([first, walk]));
    await laptop.storage.save(planner([first, walk, tea]));
    await vi.waitFor(() => {
      expect(server.store.head()).toBe(3);
    });
    // An earlier build could skip event 2, apply event 3 and checkpoint the result.
    const log = await openLog('planner', phone.factory);
    const { whole } = assemble([], server.store.sharedAfter(0));
    const kept = whole.filter((shared) => shared.seq !== 2);
    await log.appendShared(kept);
    await log.writeCheckpoint(
      project(kept.map((shared) => ({ ...shared.event, step: shared.seq }))),
      'shared',
    );

    // Offline, it still shows what it had. Once connected it is repaired, and it stays repaired.
    const offline = aDevice(server, 'phone', phone.factory, false);
    expect(monOf(await offline.storage.load())).toEqual(['Morning pages', 'Tea']);
    const refreshed = aDevice(server, 'phone', phone.factory);
    await refreshed.storage.load();
    await vi.waitFor(() => {
      expect(monOf(refreshed.seen.last)).toEqual(['Morning pages', 'Walk', 'Tea']);
    });
    await vi.waitFor(async () => {
      const again = aDevice(server, 'phone', phone.factory, false);
      expect(monOf(await again.storage.load())).toEqual(['Morning pages', 'Walk', 'Tea']);
    });
  });
});
