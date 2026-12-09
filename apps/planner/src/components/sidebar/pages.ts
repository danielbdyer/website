// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Loc, View } from '../../store';
import type { List, PageKind } from '../../types';
import type { IconName } from './glyphs';

export const sameView = (a: View, b: View) =>
  a.name === b.name &&
  (a.name !== 'list' || a.listId === (b as { listId: string }).listId) &&
  (a.name !== 'archive' || a.weekId === (b as { weekId: string }).weekId);

const PAGE_ICONS: Partial<Record<PageKind, IconName>> = {
  journal: 'journal',
  board: 'board',
  gantt: 'gantt',
  social: 'social',
};

export const pageIcon = (kind: PageKind | undefined): IconName =>
  (kind && PAGE_ICONS[kind]) ?? 'doc';

/** Returns where a to-do dropped on a page's row goes: a board's first column, or the page itself. */
export function pageDropLoc(page: List): Loc | undefined {
  const kind = page.kind ?? 'doc';
  if (kind === 'journal' || kind === 'gantt') return;
  if (kind !== 'board') return { kind: 'list', listId: page.id };
  const first = page.columns?.[0];
  return first ? { kind: 'column', listId: page.id, columnId: first.id } : undefined;
}
