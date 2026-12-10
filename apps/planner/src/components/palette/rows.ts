// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { buildIndex, type Entry, type Group } from '../../search';
import type { AppData } from '../../types';

/** A result with its row number in the whole list, counting from 0 across every group. */
export interface Row {
  readonly entry: Entry;
  readonly row: number;
}

export interface RowGroup {
  readonly section: string;
  readonly rows: readonly Row[];
}

/** Numbers every result across the groups, in the order they are shown. */
export const numberRows = (groups: readonly Group[]): readonly RowGroup[] =>
  groups.reduce<{ readonly groups: readonly RowGroup[]; readonly next: number }>(
    (numbered, group) => ({
      groups: [
        ...numbered.groups,
        {
          section: group.section,
          rows: group.entries.map((entry, offset) => ({ entry, row: numbered.next + offset })),
        },
      ],
      next: numbered.next + group.entries.length,
    }),
    { groups: [], next: 0 },
  ).groups;

/** The id of a result's row, which the search field points to when the row is selected. */
export const rowId = (entry: Entry): string => `pal-${entry.id}`;

/** Returns the row the arrow keys move to, wrapping at either end. */
export const stepRow = (row: number, by: 1 | -1, count: number): number =>
  (row + by + count) % count;

const indexes = new WeakMap<AppData, readonly Entry[]>();

/** Returns everything search can find in a planner. Built once for each version of the planner, so
 *  typing in the palette does not build it again. */
export const entriesOf = (data: AppData): readonly Entry[] => {
  const known = indexes.get(data);
  if (known) return known;
  const entries = buildIndex(data);
  indexes.set(data, entries);
  return entries;
};
