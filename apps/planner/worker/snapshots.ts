// Computes the shared log's projection on the server from its latest snapshot, and keeps a new snapshot
// every SNAPSHOT_EVERY events (src/sync/snapshot.ts).

import { EMPTY, project, type Projection } from '../src/log/project';
import { readSnapshot, SNAPSHOT_EVERY, toSnapshot } from '../src/sync/snapshot';
import { sharedEvents, type Store } from './log';

/** Applies the shared log's events after `from`, some at a time, so a long log is never all in memory. */
const projectRest = (store: Store, from: Projection): Projection => {
  const events = sharedEvents(store, from.step, SNAPSHOT_EVERY);
  return events.length === 0 ? from : projectRest(store, project(events, from));
};

const fromSnapshot = (store: Store): Projection => {
  const snapshot = store.snapshot();
  return (snapshot === undefined ? undefined : readSnapshot(snapshot)) ?? EMPTY;
};

/** Returns the projection of the whole shared log, going on from `known`, or from the snapshot when
 *  nothing is known yet. */
export const projectShared = (store: Store, known: Projection): Projection =>
  projectRest(store, known.step === 0 ? fromSnapshot(store) : known);

export const isSnapshotDue = (store: Store): boolean =>
  store.head() - store.snapshotSeq() >= SNAPSHOT_EVERY;

export const keepSnapshot = (store: Store, projection: Projection): void => {
  store.saveSnapshot(toSnapshot(projection));
};
