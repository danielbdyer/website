import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { answer, type Store } from '../../worker/log';
import { logAdapter } from '../log/adapter';
import { openLog } from '../log/idb';
import type { AppData } from '../types';
import { syncClient } from './client';
import type { Connection, Listener } from './connection';
import type { ClientMessage, Piece } from './protocol';

/** The server's store, kept in memory, as the room keeps it in SQLite. */
const memoryStore = (): Store & { readonly text: () => string } => {
  const cell: {
    pieces: readonly Piece[];
    events: readonly { seq: number; origin: string; originStep: number }[];
  } = { pieces: [], events: [] };
  const same =
    (origin: string, originStep: number) => (p: { origin: string; originStep: number }) =>
      p.origin === origin && p.originStep === originStep;
  const heldOf = (origin: string, originStep: number) => {
    const seq = cell.events.find(same(origin, originStep))?.seq;
    return cell.pieces
      .filter(same(origin, originStep))
      .toSorted((a, b) => a.index - b.index)
      .map((p) => (seq === undefined ? p : { ...p, seq }));
  };
  return {
    head: () => cell.events.at(-1)?.seq ?? 0,
    sharedAfter: (after) =>
      cell.events
        .filter((e) => e.seq > after)
        .flatMap((e) => heldOf(e.origin, e.originStep).flatMap((p) => ('seq' in p ? [p] : []))),
    heldOf,
    keep: (piece) => {
      const known = cell.pieces.some(
        (p) => same(piece.origin, piece.originStep)(p) && p.index === piece.index,
      );
      if (!known) cell.pieces = [...cell.pieces, piece];
    },
    share: (origin, originStep) => {
      const seq = (cell.events.at(-1)?.seq ?? 0) + 1;
      cell.events = [...cell.events, { seq, origin, originStep }];
      return seq;
    },
    forget: (origin, originStep) => {
      cell.pieces = cell.pieces.filter((p) => !same(origin, originStep)(p));
    },
    text: () => cell.pieces.map((p) => p.text).join(''),
  };
};

interface Line {
  readonly listener: Listener;
  greeted: boolean;
  open: boolean;
}

/** The server, and a line to it per device that can be cut and mended. */
const theServer = () => {
  const store = memoryStore();
  const all: { lines: readonly Line[] } = { lines: [] };
  const deliver = (line: Line, message: ClientMessage) => {
    const replies = answer(store, message, line.greeted);
    if (message.type === 'hello') line.greeted = true;
    replies.forEach(({ to, message: reply }) => {
      const targets = to === 'sender' ? [line] : all.lines.filter((l) => l.open && l.greeted);
      targets.forEach((target) => {
        setTimeout(() => {
          if (target.open) target.listener.heard(reply);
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
  return { store, connect };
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

/** One device: its own browser storage, its own planner, a line to the server. */
const aDevice = (
  server: ReturnType<typeof theServer>,
  name: string,
  factory = new IDBFactory(),
  online = true,
) => {
  const seen: { last: AppData | undefined; line: (Connection & { line: Line }) | undefined } = {
    last: undefined,
    line: undefined,
  };
  const storage = logAdapter(openLog('planner', factory), {
    sync: syncClient({
      newDevice: () => name,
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

describe('two devices, one week, through the server', () => {
  it('a new device takes the planner it finds, and does not lay its empty one over it', async () => {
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

  it('keeps what each wrote while one was offline, and both end on the same planner', async () => {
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

    // The phone goes underground, and both keep writing.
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

    // Back above ground: a new line, a new hello.
    if (phoneLine !== undefined) phoneLine.open = true;
    phoneLine?.listener.opened();
    await vi.waitFor(() => {
      expect(monOf(phone.seen.last)).toEqual(['Walk by the water', 'Morning pages', 'Call Mom']);
      expect(monOf(laptop.seen.last)).toEqual(['Walk by the water', 'Morning pages', 'Call Mom']);
    });
  });

  it('never sends the keys a device keeps, and still shows them on that device', async () => {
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

    // The laptop, opened again, shows the shared planner with its own key laid back on.
    const again = aDevice(server, 'laptop', laptop.factory);
    const reopened = await again.storage.load();
    expect(reopened?.settings.geminiKey).toBe('sk-laptop-only');
  });

  it('opens offline as it last heard, with what it wrote since, and sends that once it can', async () => {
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

    // The tab closes; it opens again, still offline.
    const reopened = aDevice(server, 'laptop', laptop.factory, false);
    expect(monOf(await reopened.storage.load())).toEqual(['Morning pages, then tea']);

    // Online again, on the real server: what it wrote goes up, and only that.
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
