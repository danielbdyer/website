// What search, the review panel and the person's openings write to the log (EPIC.md Phase 5, step
// 5.1; INV-PLN-016).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordChoice } from '../components/palette/record';
import { usePanel } from '../components/discussion/state';
import { AUTHOR, type NewEvent } from '../log/events';
import { discussionOpening } from '../discussion/check';
import { AGENT, december, logOf, newId, planner } from '../discussion/fixtures';
import { EMPTY_DISCUSSIONS } from '../discussion/fold';
import { discussionOpenedEvent } from '../log/events';
import { project } from '../log/project';
import type { Entry } from '../search';
import { defaultData, useStore } from '../store';
import { startRecording } from './recording';

const storageMock = vi.hoisted(() => ({
  record: vi.fn((_write: (who: { actor: string }, at: string) => unknown) => Promise.resolve()),
  save: vi.fn(() => Promise.resolve()),
  discussions: vi.fn(),
}));
vi.mock('../storage', () => ({
  storage: storageMock,
  onDiscussionsChange: () => () => {},
  onRemoteChange: () => {},
}));

/** The events written since the test began, in order. */
const eventsWritten = (): readonly NewEvent[] =>
  storageMock.record.mock.calls.map(
    ([write]) => write({ actor: AUTHOR }, '2026-12-10T09:00:00.000Z') as NewEvent,
  );

// A planner whose pages hold no blocks: indexing a block's text needs a DOM.
const start = defaultData();
const data = {
  ...start,
  week: {
    ...start.week,
    days: { mon: [], tue: [], wed: [], thu: [], fri: [], weekend: [], notes: [] },
  },
  lists: [
    { id: 'p1', name: 'Cello practice', kind: 'doc' as const, items: [] },
    { id: 'p2', name: 'Bach', kind: 'doc' as const, items: [] },
  ],
  archive: [],
};

let stop: () => void = () => {};
beforeEach(() => {
  storageMock.record.mockClear();
  useStore.setState({ data, view: { name: 'week' }, palette: false });
  stop = startRecording();
});
afterEach(() => stop());

describe('openings', () => {
  it('records a page or an archived week the person opens, once', () => {
    useStore.getState().setView({ name: 'list', listId: 'p1' });
    useStore.getState().setView({ name: 'list', listId: 'p1' });
    useStore.getState().setView({ name: 'archive', weekId: 'w0' });
    useStore.getState().setView({ name: 'week' });
    expect(eventsWritten().map((event) => event.payload)).toEqual([
      { target: { kind: 'page', id: 'p1' } },
      { target: { kind: 'week', id: 'w0' } },
    ]);
  });
});

describe('search', () => {
  const open = () => useStore.setState({ palette: true });

  it('records nothing when the palette closes with nothing typed', () => {
    open();
    useStore.setState({ palette: false });
    expect(eventsWritten()).toEqual([]);
  });

  it('records what it showed when it closes after something was typed', async () => {
    const { noteQuery } = await import('../components/palette/record');
    open();
    noteQuery('cel');
    noteQuery('cello');
    useStore.setState({ palette: false });
    const events = eventsWritten();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'retrieval.surfaced',
      payload: { shownIn: 'search', query: 'cello', candidates: [{ kind: 'page', id: 'p1' }] },
    });
  });

  it('records the retrieval and then the opening when a result is chosen, and nothing more on close', () => {
    open();
    const page: Entry = {
      id: 'p:p2',
      kind: 'page',
      title: 'Bach',
      where: 'Page',
      section: 'Pages',
      weight: 85,
      icon: 'page',
      view: { name: 'list', listId: 'p2' },
    };
    const groups = [{ section: 'Pages', entries: [page] }];
    recordChoice(page, 'bach', groups);
    useStore.getState().setView({ name: 'list', listId: 'p2' });
    useStore.setState({ palette: false });
    const [shown, opened, ...rest] = eventsWritten();
    expect(shown).toMatchObject({ kind: 'retrieval.surfaced', payload: { query: 'bach' } });
    expect(opened).toMatchObject({
      kind: 'planner.opened',
      payload: { target: { kind: 'page', id: 'p2' } },
    });
    const retrievalId = shown?.kind === 'retrieval.surfaced' ? shown.payload.id : undefined;
    expect(retrievalId).toBeDefined();
    expect(opened?.payload).toHaveProperty('retrieval', retrievalId);
    expect(rest).toEqual([]);
  });

  it('records nothing when a command is chosen', () => {
    open();
    const command: Entry = {
      id: 'cmd:dark',
      kind: 'command',
      command: 'theme:dark',
      title: 'Theme: dark',
      where: '',
      section: 'Commands',
      weight: 90,
      icon: 'cmd',
    };
    recordChoice(command, 'dark', [{ section: 'Commands', entries: [command] }]);
    useStore.setState({ palette: false });
    expect(eventsWritten()).toEqual([]);
  });
});

describe('the review panel', () => {
  const openOn = (day: number) =>
    discussionOpenedEvent(
      AGENT,
      december(day),
      discussionOpening(
        planner(),
        EMPTY_DISCUSSIONS,
        { blocks: ['b1'], text: `Day ${String(day)}?`, suggestions: [] },
        newId,
      ),
    );

  it('records the discussions it shows, in the order shown, and only those', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    storageMock.discussions.mockReturnValue(
      project(logOf([5, 3, 8, 4, 7].map(openOn))).discussions,
    );
    usePanel.getState().open();
    vi.useRealTimers();
    const ids = usePanel.getState().ids ?? [];
    expect(ids).toHaveLength(3);
    expect(eventsWritten()).toEqual([
      expect.objectContaining({
        kind: 'retrieval.surfaced',
        payload: expect.objectContaining({ shownIn: 'review', candidates: ids }),
      }),
    ]);
  });
});
