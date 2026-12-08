// The planner's log on this device: IndexedDB, the one place in src/log that performs an
// effect. Events are appended, never changed; each one's step is the key IndexedDB gives it, so
// two tabs appending at once still make one order. A checkpoint is a projection kept beside the
// log so loading starts there. Written here, so it meets the house's bar from birth.

import type { PlannerEvent, Unstepped } from './events';
import type { Projection } from './project';

export interface LogStore {
  /** Append one event; resolves with its step once it is committed. */
  readonly append: (event: Unstepped) => Promise<number>;
  /** Every event after `step`, in order. */
  readonly readAfter: (step: number) => Promise<readonly PlannerEvent[]>;
  readonly readCheckpoint: () => Promise<Projection | undefined>;
  readonly writeCheckpoint: (projection: Projection) => Promise<void>;
}

const EVENTS = 'events';
const CHECKPOINTS = 'checkpoints';
const LATEST = 'latest';

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.addEventListener('success', () => {
      resolve(request.result);
    });
    request.addEventListener('error', () => {
      reject(request.error ?? new Error('IndexedDB request failed'));
    });
  });

const committed = (tx: IDBTransaction): Promise<void> =>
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

const opened = (factory: IDBFactory, name: string): Promise<IDBDatabase> => {
  const request = factory.open(name, 1);
  request.addEventListener('upgradeneeded', () => {
    request.result.createObjectStore(EVENTS, { autoIncrement: true });
    request.result.createObjectStore(CHECKPOINTS);
  });
  return done(request);
};

const storeOf = (db: IDBDatabase): LogStore => ({
  append: async (event) => {
    const tx = db.transaction(EVENTS, 'readwrite', { durability: 'relaxed' });
    const key = done(tx.objectStore(EVENTS).add(event));
    await committed(tx);
    return Number(await key);
  },
  readAfter: async (step) => {
    const tx = db.transaction(EVENTS, 'readonly');
    const range = IDBKeyRange.lowerBound(step, true);
    const [values, keys] = await Promise.all([
      done(tx.objectStore(EVENTS).getAll(range)),
      done(tx.objectStore(EVENTS).getAllKeys(range)),
    ]);
    return values.map(
      (value: Unstepped, index): PlannerEvent => ({
        ...value,
        step: Number(keys[index]),
      }),
    );
  },
  readCheckpoint: async () => {
    const tx = db.transaction(CHECKPOINTS, 'readonly');
    const found: unknown = await done(tx.objectStore(CHECKPOINTS).get(LATEST));
    return (found ?? undefined) as Projection | undefined;
  },
  writeCheckpoint: async (projection) => {
    const tx = db.transaction(CHECKPOINTS, 'readwrite', { durability: 'relaxed' });
    tx.objectStore(CHECKPOINTS).put(projection, LATEST);
    await committed(tx);
  },
});

/** The log named `name`, opened on this device. */
export const openLog = async (
  name = 'planner',
  factory: IDBFactory = indexedDB,
): Promise<LogStore> => storeOf(await opened(factory, name));
