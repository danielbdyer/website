// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { View } from '../../store';
import type { PageKind } from '../../types';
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
  source: 'source',
};

export const pageIcon = (kind: PageKind | undefined): IconName =>
  (kind && PAGE_ICONS[kind]) ?? 'doc';
