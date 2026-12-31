import { describe, expect, it } from 'vitest';
import { authored, changedEvent, seededEvent, type NewEvent } from '../src/log/events';
import { EMPTY, project } from '../src/log/project';
import { toPieces } from '../src/sync/protocol';
import { SNAPSHOT_EVERY, SNAPSHOT_VERSION } from '../src/sync/snapshot';
import { append, sharedEvents, welcome } from './log';
import { isSnapshotDue, keepSnapshot, projectShared } from './snapshots';
import { memoryStore } from './store.fixture';

const AT = '2026-12-08T09:00:00.000Z';
const note = (text: string): NewEvent =>
  changedEvent(authored, AT, [{ op: 'set', path: ['note'], value: text }]);

/** A shared log of `count` events, the first a seed. */
const logOf = (count: number) => {
  const store = memoryStore();
  append(store, toPieces('laptop', 1, seededEvent(authored, AT, { note: '' })));
  Array.from({ length: count - 1 }, (_, n) =>
    append(store, toPieces('laptop', n + 2, note(String(n + 2)))),
  );
  return store;
};

const typesOf = (replies: ReturnType<typeof welcome>) => replies.map(({ message }) => message.type);

describe('snapshots of the shared log', () => {
  it('are due every SNAPSHOT_EVERY events, and give the same planner as every event', () => {
    const store = logOf(SNAPSHOT_EVERY - 1);
    expect(isSnapshotDue(store)).toBe(false);
    append(store, toPieces('laptop', SNAPSHOT_EVERY, note('due')));
    expect(isSnapshotDue(store)).toBe(true);
    keepSnapshot(store, projectShared(store, EMPTY));
    expect(isSnapshotDue(store)).toBe(false);
    append(store, toPieces('laptop', SNAPSHOT_EVERY + 1, note('after')));
    expect(projectShared(store, EMPTY)).toEqual(project(sharedEvents(store)));
  });

  it('go to a device that is far behind and reads this version, and to no other', () => {
    const store = logOf(SNAPSHOT_EVERY + 1);
    keepSnapshot(store, projectShared(store, EMPTY));
    expect(typesOf(welcome(store, 0, SNAPSHOT_VERSION))).toEqual(['welcome', 'snapshot']);
    expect(typesOf(welcome(store, 0))).not.toContain('snapshot');
    expect(typesOf(welcome(store, 0, SNAPSHOT_VERSION + 1))).not.toContain('snapshot');
    expect(typesOf(welcome(store, SNAPSHOT_EVERY, SNAPSHOT_VERSION))).not.toContain('snapshot');
  });
});

describe('typing combined into one event', () => {
  it('is never followed by a shorter run it covers, sent by another tab of the device', () => {
    const store = logOf(1);
    append(store, toPieces('laptop', 5, { ...note('tea'), covers: [3, 4] } as NewEvent));
    const late = append(store, toPieces('laptop', 4, { ...note('te'), covers: [3] } as NewEvent));
    expect(store.head()).toBe(2);
    expect(late).toMatchObject([
      { to: 'sender', message: { type: 'shared', pieces: [{ originStep: 5 }] } },
    ]);
    append(store, toPieces('laptop', 2, note('another tab typed this')));
    expect(store.head()).toBe(3);
  });
});
