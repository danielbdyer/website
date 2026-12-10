// A retrieval names what was shown, in the order shown (INV-PLN-016).

import { describe, expect, it } from 'vitest';
import type { Entry } from '../search';
import { reviewRetrieval } from './review';
import { searchRetrieval, targetOf, targetOfView } from './shown';

const base = { title: '', where: '', section: '', weight: 0, icon: 'page' as const };
const block: Entry = { ...base, id: 'b:b1', kind: 'block', blockId: 'b1', view: { name: 'week' } };
const page: Entry = { ...base, id: 'p:p1', kind: 'page', view: { name: 'list', listId: 'p1' } };
const week: Entry = { ...base, id: 'w:w0', kind: 'week', view: { name: 'archive', weekId: 'w0' } };
const task: Entry = { ...base, id: 't:t1', kind: 'task', view: { name: 'list', listId: 'g1' } };
const command: Entry = { ...base, id: 'cmd:week', kind: 'command', command: 'week' };

describe('searchRetrieval', () => {
  it('names the results in the order shown, across groups, and leaves out commands', () => {
    const groups = [
      { section: 'Commands', entries: [command] },
      { section: 'This week', entries: [block, page] },
      { section: 'Past weeks', entries: [week, task] },
    ];
    expect(searchRetrieval('r1', '  cello ', groups)).toEqual({
      id: 'r1',
      shownIn: 'search',
      query: 'cello',
      candidates: [
        { kind: 'block', id: 'b1' },
        { kind: 'page', id: 'p1' },
        { kind: 'week', id: 'w0' },
        { kind: 'task', id: 't1' },
      ],
    });
  });

  it('opens nothing for a command', () => {
    expect(targetOf(command)).toBeUndefined();
  });
});

describe('reviewRetrieval', () => {
  it('names the discussions the panel shows, in order', () => {
    expect(reviewRetrieval('r2', ['d3', 'd1'])).toEqual({
      id: 'r2',
      shownIn: 'review',
      candidates: ['d3', 'd1'],
    });
  });
});

describe('targetOfView', () => {
  it('opens a page or an archived week, and records neither this week nor the guide', () => {
    expect(targetOfView({ name: 'list', listId: 'p1' })).toEqual({ kind: 'page', id: 'p1' });
    expect(targetOfView({ name: 'archive', weekId: 'w0' })).toEqual({ kind: 'week', id: 'w0' });
    expect(targetOfView({ name: 'week' })).toBeUndefined();
    expect(targetOfView({ name: 'guide' })).toBeUndefined();
  });
});
