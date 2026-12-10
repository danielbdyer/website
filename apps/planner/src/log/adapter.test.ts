import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types';
import { logAdapter, type PlannerStorage } from './adapter';
import {
  changedEvent,
  discussionDecidedEvent,
  draftedEvent,
  retrievalSurfacedEvent,
  discussionOpenedEvent,
  parsePlannerEvent,
} from './events';
import { openLog } from './idb';
import { project } from './project';

const fresh = () => new IDBFactory();
const openTestLog = (factory: IDBFactory) => openLog('planner', factory);
const planner = (text: string, done = false) =>
  ({
    version: 1,
    updatedAt: 1,
    week: { days: { mon: [{ id: 'a', type: 'todo', text, done }] } },
    archive: [],
    lists: [],
  }) as unknown as AppData;

const withText = (base: AppData, text: string) =>
  ({
    ...base,
    week: { days: { mon: [{ id: 'a', type: 'todo', text, done: false }] } },
  }) as unknown as AppData;

describe('the log adapter', () => {
  it('seeds a new planner, then appends each change as one small event', async () => {
    const factory = fresh();
    const storage = logAdapter(openTestLog(factory));
    expect(await storage.load()).toBeNull();
    await storage.save(planner(''));
    await storage.save(withText(planner(''), 'M'));
    await storage.save(withText(planner(''), 'Mo'));
    const events = await storage.exportLog();
    expect(events.map((e) => e.kind)).toEqual([
      'planner.seeded',
      'planner.changed',
      'planner.changed',
    ]);
    expect(events.map((e) => e.actor)).toEqual(['runtime', 'author:danny', 'author:danny']);
    expect(events.at(-1)).toMatchObject({ payload: { ops: [{ op: 'set', value: 'Mo' }] } });
  });

  it('loads the same planner in a fresh process, with and without a checkpoint', async () => {
    const factory = fresh();
    const first = logAdapter(openTestLog(factory), { checkpointEvery: 2 });
    await first.load();
    await first.save(planner(''));
    await first.save(withText(planner(''), 'Morning'));
    await first.save(withText(planner(''), 'Morning pages'));
    await first.save(withText(planner(''), 'Morning pages, then a walk'));
    const again = logAdapter(openTestLog(factory));
    expect(await again.load()).toEqual(withText(planner(''), 'Morning pages, then a walk'));
  });

  it('imports a planner from the old storage as its first event, once', async () => {
    const factory = fresh();
    const legacy: PlannerStorage = {
      load: () => Promise.resolve(planner('from before')),
      save: () => Promise.resolve(),
    };
    const storage = logAdapter(openTestLog(factory), { legacy });
    expect(await storage.load()).toEqual(planner('from before'));
    const reopened = logAdapter(openTestLog(factory), { legacy });
    expect(await reopened.load()).toEqual(planner('from before'));
    const events = await reopened.exportLog();
    expect(events.map((e) => [e.kind, e.actor])).toEqual([
      ['planner.seeded', 'import:localStorage'],
    ]);
  });

  it('saves the planner to the old storage on a device where the log cannot open', async () => {
    const kept: AppData[] = [];
    const legacy: PlannerStorage = {
      load: () => Promise.resolve(planner('from before')),
      save: (data) => Promise.resolve(void kept.splice(kept.length, 0, data)),
    };
    const storage = logAdapter(Promise.reject(new Error('IndexedDB refused')), { legacy });
    expect(await storage.load()).toEqual(planner('from before'));
    await storage.save(withText(planner(''), 'still here'));
    expect(kept).toEqual([withText(planner(''), 'still here')]);
  });

  it('saves drafts, so closing the tab loses nothing', async () => {
    const factory = fresh();
    const storage = logAdapter(openTestLog(factory));
    await storage.load();
    await storage.save(planner(''));
    await storage.saveDraft('week:mon', 'half a thou');
    await storage.saveDraft('week:mon', 'half a thought');
    const reopened = logAdapter(openTestLog(factory));
    await reopened.load();
    expect(reopened.draft('week:mon')).toBe('half a thought');
    await reopened.saveDraft('week:mon', '');
    const third = logAdapter(openTestLog(factory));
    await third.load();
    expect(third.draft('week:mon')).toBe('');
  });

  it("attributes an agent's change to the agent, with its because", async () => {
    const factory = fresh();
    const storage = logAdapter(openTestLog(factory));
    await storage.load();
    await storage.save(planner(''));
    const who = { actor: 'agent:assistant', because: 'Danny asked to mark the morning pages done' };
    await storage.as(who, () => storage.save(planner('', true)));
    const events = await storage.exportLog();
    const last = events.at(-1);
    expect(last).toMatchObject(who);
    expect(() => parsePlannerEvent(last)).not.toThrow();
    expect(() => parsePlannerEvent({ ...last, because: undefined })).toThrow(/INV-FAB-011/);
  });

  it('records what was shown without changing the planner, and refuses other events', async () => {
    const factory = fresh();
    const storage = logAdapter(openTestLog(factory));
    await storage.load();
    await storage.save(planner(''));
    await storage.record((who, at) =>
      retrievalSurfacedEvent(who, at, {
        id: 'r1',
        shownIn: 'search',
        query: 'cello',
        candidates: [],
      }),
    );
    await expect(
      storage.record((who, at) => draftedEvent(who, at, 'week:mon', 'x')),
    ).rejects.toThrow(/not a retrieval or an opening/);
    const events = await storage.exportLog();
    expect(events.at(-1)).toMatchObject({ kind: 'retrieval.surfaced', actor: 'author:danny' });
    const reopened = logAdapter(openTestLog(factory));
    expect(await reopened.load()).toEqual(planner(''));
  });

  it('calls onPersisted with each step once it is committed', async () => {
    const steps: number[] = [];
    const storage = logAdapter(openTestLog(fresh()), {
      onPersisted: (step) => steps.splice(steps.length, 0, step),
    });
    await storage.load();
    await storage.save(planner(''));
    await storage.save(withText(planner(''), 'x'));
    expect(steps).toEqual([1, 2]);
  });

  it('projects the same planner from the same log, every time, and every event parses', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.string({ maxLength: 8 }), { minLength: 1, maxLength: 12 }),
        async (texts) => {
          const storage = logAdapter(openTestLog(fresh()));
          await storage.load();
          await storage.save(planner(''));
          await texts.reduce(
            (before, text) => before.then(() => storage.save(withText(planner(''), text))),
            Promise.resolve(),
          );
          const events = await storage.exportLog();
          events.forEach((event) => parsePlannerEvent(event));
          // Round-trips through JSON on purpose: the log must survive being sent between devices as text.
          const portable = JSON.parse(JSON.stringify(events)) as typeof events; // eslint-disable-line unicorn/prefer-structured-clone
          expect(project(portable).document).toEqual(project(events).document);
          expect(project(events).document).toEqual(withText(planner(''), texts.at(-1) ?? ''));
        },
      ),
      { numRuns: 25 },
    );
  });

  it('keeps discussions separate from the document, through a checkpoint and a reload', async () => {
    const factory = fresh();
    const heard: number[] = [];
    const storage = logAdapter(openTestLog(factory), {
      checkpointEvery: 1,
      onDiscussions: (state) => heard.push(Object.keys(state.discussions).length),
    });
    await storage.load();
    await storage.save(planner('Call Mom'));
    const comment = {
      id: 'c1',
      text: 'Who?',
      suggestions: [{ id: 's1', block: 'a', tag: 'person', values: {} }],
    };
    const opening = {
      discussion: 'd1',
      schema: 'v0',
      anchors: [{ block: 'a', quote: 'Call Mom' }],
      comment,
    };
    await storage.as({ actor: 'agent:claude', because: 'A test.' }, () =>
      storage.discuss((who, at) => discussionOpenedEvent(who, at, opening)),
    );
    await storage.discuss((who, at) => discussionDecidedEvent(who, at, 'd1', 's1', 'accepted'));
    expect(heard).toEqual([1, 1]);
    const reopened = logAdapter(openTestLog(factory));
    expect(await reopened.load()).toEqual(planner('Call Mom'));
    expect(reopened.discussions().discussions.d1?.decisions).toMatchObject([
      { suggestion: 's1', kind: 'accepted', by: 'author:danny' },
    ]);
    await expect(storage.discuss((who, at) => changedEvent(who, at, []))).rejects.toThrow(
      /not a discussion event/,
    );
  });
});
