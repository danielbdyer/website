// The planner's log on this device, in IndexedDB; the only module in src/log with side effects.
// Events are appended, never changed. Each event's step is the key IndexedDB assigns, so two tabs
// appending at once still get one order. A checkpoint is a stored projection, so loading starts from
// it. Once the planner is shared (src/sync), this database also stores the shared log in seq order,
// its own checkpoint, and the device's metadata (meta).

import type { SharedEvent } from '../sync/protocol';
import { coveredSteps } from '../sync/typing';
import type { PlannerEvent, NewEvent } from './events';
import { completeProjection, type Projection } from './project';

/** Which checkpoint: this device's own log, or the shared log. */
export type CheckpointKey = 'latest' | 'shared';

export interface LogStore {
  /** Appends one event; resolves with its step once it is committed. */
  readonly append: (event: NewEvent) => Promise<number>;
  /** Returns every event after `step`, in order. */
  readonly readAfter: (step: number) => Promise<readonly PlannerEvent[]>;
  readonly readCheckpoint: (key?: CheckpointKey) => Promise<Projection | undefined>;
  readonly writeCheckpoint: (projection: Projection, key?: CheckpointKey) => Promise<void>;
  /** Stores events from the shared log by seq; storing one again leaves it unchanged. */
  readonly appendShared: (shared: readonly SharedEvent[]) => Promise<void>;
  /** Returns every shared event after `seq`, in order, with its seq as its step. */
  readonly readSharedAfter: (seq: number) => Promise<readonly PlannerEvent[]>;
  /** Replaces the stored shared log with a projection of it, in one transaction. The events after the
   *  projection's step are appended from there. */
  readonly resetShared: (projection: Projection) => Promise<void>;
  /** Returns false if an event is missing from the shared events stored since the last reset, up to
   *  and including `seq`. */
  readonly hasSharedThrough: (seq: number) => Promise<boolean>;
  /** Returns the origin steps after `after` that the shared log holds from `origin`: those of its
   *  events, and those of the typing they cover. */
  readonly sharedSteps: (origin: string, after: number) => Promise<readonly number[]>;
  readonly readMeta: (key: string) => Promise<unknown>;
  readonly writeMeta: (key: string, value: unknown) => Promise<void>;
}

const EVENTS = 'events';
const CHECKPOINTS = 'checkpoints';
const SHARED = 'shared';
const BY_ORIGIN = 'byOrigin';
const META = 'meta';
/** The seq the stored shared events follow: that of the projection last given to resetShared. */
const SHARED_BASE = 'sharedBase';

const awaitRequest = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => {
      resolve(request.result);
    });
    request.addEventListener('error', () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    });
  });

const awaitTransaction = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.addEventListener('complete', () => {
      resolve();
    });
    tx.addEventListener('error', () => {
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
    });
    tx.addEventListener('abort', () => {
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  });

/** Version 1 holds this device's log; version 2 adds the shared log and the device's metadata. */
const upgrade = (db: IDBDatabase, from: number): void => {
  if (from < 1) {
    db.createObjectStore(EVENTS, { autoIncrement: true });
    db.createObjectStore(CHECKPOINTS);
  }
  if (from < 2) {
    db.createObjectStore(SHARED, { keyPath: 'seq' }).createIndex(BY_ORIGIN, [
      'origin',
      'originStep',
    ]);
    db.createObjectStore(META);
  }
};

const openDatabase = (factory: IDBFactory, name: string): Promise<IDBDatabase> => {
  const request = factory.open(name, 2);
  request.addEventListener('upgradeneeded', (event) => {
    upgrade(request.result, event.oldVersion);
  });
  return awaitRequest(request);
};

const writeStore = async (db: IDBDatabase, name: string, act: (store: IDBObjectStore) => void) => {
  const tx = db.transaction(name, 'readwrite', { durability: 'relaxed' });
  act(tx.objectStore(name));
  await awaitTransaction(tx);
};

const read = <T>(db: IDBDatabase, name: string, ask: (store: IDBObjectStore) => IDBRequest<T>) =>
  awaitRequest(ask(db.transaction(name, 'readonly').objectStore(name)));

const storeOf = (db: IDBDatabase): LogStore => ({
  append: async (event) => {
    const tx = db.transaction(EVENTS, 'readwrite', { durability: 'relaxed' });
    const key = awaitRequest(tx.objectStore(EVENTS).add(event));
    await awaitTransaction(tx);
    return Number(await key);
  },
  readAfter: async (step) => {
    const tx = db.transaction(EVENTS, 'readonly');
    const range = IDBKeyRange.lowerBound(step, true);
    const [values, keys] = await Promise.all([
      awaitRequest(tx.objectStore(EVENTS).getAll(range)),
      awaitRequest(tx.objectStore(EVENTS).getAllKeys(range)),
    ]);
    return values.map(
      (value: NewEvent, index): PlannerEvent => ({
        ...value,
        step: Number(keys[index]),
      }),
    );
  },
  readCheckpoint: async (key = 'latest') => {
    const found: unknown = await read(db, CHECKPOINTS, (store) => store.get(key));
    // A checkpoint written before discussions existed has no `discussions`.
    return found === undefined || found === null ? undefined : completeProjection(found);
  },
  writeCheckpoint: (projection, key = 'latest') =>
    writeStore(db, CHECKPOINTS, (store) => store.put(projection, key)),
  appendShared: (shared) =>
    writeStore(db, SHARED, (store) => {
      shared.forEach(({ seq, origin, originStep, event }) =>
        store.put({ seq, origin, originStep, event }),
      );
    }),
  readSharedAfter: async (seq) => {
    const kept: readonly SharedEvent[] = await read(db, SHARED, (store) =>
      store.getAll(IDBKeyRange.lowerBound(seq, true)),
    );
    return kept.map((shared) => ({ ...shared.event, step: shared.seq }));
  },
  resetShared: async (projection) => {
    const tx = db.transaction([SHARED, CHECKPOINTS, META], 'readwrite', { durability: 'relaxed' });
    tx.objectStore(SHARED).clear();
    tx.objectStore(CHECKPOINTS).put(projection, 'shared');
    tx.objectStore(META).put(projection.step, SHARED_BASE);
    await awaitTransaction(tx);
  },
  hasSharedThrough: async (seq) => {
    const base = Number((await read(db, META, (store) => store.get(SHARED_BASE))) ?? 0);
    if (seq <= base) return true;
    const range = IDBKeyRange.bound(base, seq, true);
    return (await read(db, SHARED, (store) => store.count(range))) === seq - base;
  },
  sharedSteps: async (origin, after) => {
    const range = IDBKeyRange.bound([origin, after], [origin, Infinity], true);
    const kept: readonly SharedEvent[] = await read(db, SHARED, (store) =>
      store.index(BY_ORIGIN).getAll(range),
    );
    return kept.flatMap((shared) => [shared.originStep, ...coveredSteps(shared.event)]);
  },
  readMeta: (key) => read(db, META, (store) => store.get(key)),
  writeMeta: (key, value) => writeStore(db, META, (store) => store.put(value, key)),
});

/** Opens the log named `name` on this device. */
export const openLog = async (
  name = 'planner',
  factory: IDBFactory = indexedDB,
): Promise<LogStore> => storeOf(await openDatabase(factory, name));
