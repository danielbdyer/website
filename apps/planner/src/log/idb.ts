// The planner's log on this device: IndexedDB, the one place in src/log that performs an
// effect. Events are appended, never changed; each one's step is the key IndexedDB gives it, so
// two tabs appending at once still make one order. A checkpoint is a projection kept beside the
// log so loading starts there. Once the planner is shared (src/sync), the shared log is kept here too,
// in the server's order, with a checkpoint of its own, and the little this device knows about itself
// (meta). Written here, so it meets the house's bar from birth.

import type { SharedEvent } from '../sync/protocol';
import type { PlannerEvent, NewEvent } from './events';
import type { Projection } from './project';

/** Which checkpoint: of this device's own log, or of the shared log. */
export type CheckpointKey = 'latest' | 'shared';

export interface LogStore {
  /** Append one event; resolves with its step once it is committed. */
  readonly append: (event: NewEvent) => Promise<number>;
  /** Every event after `step`, in order. */
  readonly readAfter: (step: number) => Promise<readonly PlannerEvent[]>;
  readonly readCheckpoint: (key?: CheckpointKey) => Promise<Projection | undefined>;
  readonly writeCheckpoint: (projection: Projection, key?: CheckpointKey) => Promise<void>;
  /** Keep events of the shared log; one already kept stays as it was. */
  readonly appendShared: (shared: readonly SharedEvent[]) => Promise<void>;
  /** Every shared event after place `seq`, in order, each stepped by its place. */
  readonly readSharedAfter: (seq: number) => Promise<readonly PlannerEvent[]>;
  /** The steps after `after` of `origin`'s events the shared log holds. */
  readonly sharedSteps: (origin: string, after: number) => Promise<readonly number[]>;
  readonly readMeta: (key: string) => Promise<unknown>;
  readonly writeMeta: (key: string, value: unknown) => Promise<void>;
}

const EVENTS = 'events';
const CHECKPOINTS = 'checkpoints';
const SHARED = 'shared';
const BY_ORIGIN = 'byOrigin';
const META = 'meta';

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

/** Version 1 held this device's log; version 2 adds the shared log and what the device knows of itself. */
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
    return (found ?? undefined) as Projection | undefined;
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
  sharedSteps: async (origin, after) => {
    const range = IDBKeyRange.bound([origin, after], [origin, Infinity], true);
    const kept: readonly SharedEvent[] = await read(db, SHARED, (store) =>
      store.index(BY_ORIGIN).getAll(range),
    );
    return kept.map((shared) => shared.originStep);
  },
  readMeta: (key) => read(db, META, (store) => store.get(key)),
  writeMeta: (key, value) => writeStore(db, META, (store) => store.put(value, key)),
});

/** The log named `name`, opened on this device. */
export const openLog = async (
  name = 'planner',
  factory: IDBFactory = indexedDB,
): Promise<LogStore> => storeOf(await openDatabase(factory, name));
