import { describe, expect, it } from 'vitest';
import type { List } from '../types';
import { pageLoc } from './pageLoc';

const page = (fields: Partial<List>): List => ({ id: 'p1', name: 'Page', items: [], ...fields });

describe('pageLoc', () => {
  it('sends blocks to a doc, a list or a social page itself', () => {
    for (const kind of [undefined, 'doc', 'list', 'social'] as const) {
      expect(pageLoc(page({ kind }))).toStrictEqual({ kind: 'list', listId: 'p1' });
    }
  });

  it('sends blocks to a board’s first column, and nowhere on a board without columns', () => {
    const columns = [
      { id: 'c1', name: 'To do', blocks: [] },
      { id: 'c2', name: 'Done', blocks: [] },
    ];
    expect(pageLoc(page({ kind: 'board', columns }))).toStrictEqual({
      kind: 'column',
      listId: 'p1',
      columnId: 'c1',
    });
    expect(pageLoc(page({ kind: 'board', columns: [] }))).toBeUndefined();
  });

  it('sends nothing to a journal or a Gantt page', () => {
    expect(pageLoc(page({ kind: 'journal' }))).toBeUndefined();
    expect(pageLoc(page({ kind: 'gantt' }))).toBeUndefined();
  });

  it('sends nothing to a source, which keeps its blocks as they came', () => {
    expect(pageLoc(page({ kind: 'source' }))).toBeUndefined();
  });
});
