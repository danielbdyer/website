import { describe, expect, it } from 'vitest';
import { defaultData } from '../../store';
import type { Entry } from '../../search';
import { entriesOf, numberRows, rowId, stepRow } from './rows';

const entry = (id: string): Entry => ({
  id,
  kind: 'page',
  title: id,
  where: '',
  section: '',
  weight: 0,
  icon: 'page',
});

describe('numberRows', () => {
  it('numbers the results across groups, in the order shown', () => {
    const groups = numberRows([
      { section: 'Pages', entries: [entry('a'), entry('b')] },
      { section: 'Past weeks', entries: [entry('c')] },
    ]);
    expect(groups.map((group) => group.rows.map(({ row }) => row))).toEqual([[0, 1], [2]]);
    expect(groups.map((group) => group.section)).toEqual(['Pages', 'Past weeks']);
  });
});

describe('stepRow', () => {
  it('wraps at either end', () => {
    expect(stepRow(2, 1, 3)).toBe(0);
    expect(stepRow(0, -1, 3)).toBe(2);
    expect(stepRow(1, 1, 3)).toBe(2);
  });
});

describe('entriesOf', () => {
  it('builds the index once for each version of the planner', () => {
    // A planner without blocks: indexing a block's text needs a DOM.
    const start = defaultData();
    const data = {
      ...start,
      week: {
        ...start.week,
        days: { mon: [], tue: [], wed: [], thu: [], fri: [], weekend: [], notes: [] },
      },
      lists: [],
      archive: [],
    };
    expect(entriesOf(data)).toBe(entriesOf(data));
    expect(entriesOf({ ...data })).not.toBe(entriesOf(data));
  });
});

describe('rowId', () => {
  it('names a row by its result', () => {
    expect(rowId(entry('p:1'))).toBe('pal-p:1');
  });
});
