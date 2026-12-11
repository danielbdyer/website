// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Loc } from '../store';
import type { List } from '../types';

/**
 * Returns where blocks sent to a page go: a board's first column, or the page itself. A journal, a
 * Gantt page, a board with no columns and a source take none: a source keeps its blocks as they
 * came. The sidebar's drop, the block menu, the selection bar and the review all send blocks to
 * pages through this.
 */
export function pageLoc(page: List): Loc | undefined {
  const kind = page.kind ?? 'doc';
  if (kind === 'journal' || kind === 'gantt' || kind === 'source') return undefined;
  if (kind !== 'board') return { kind: 'list', listId: page.id };
  const first = page.columns?.[0];
  return first ? { kind: 'column', listId: page.id, columnId: first.id } : undefined;
}
