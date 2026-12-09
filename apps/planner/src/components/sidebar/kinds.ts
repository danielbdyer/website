// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { PageKind } from '../../types';
import type { IconName } from './glyphs';

/** The New page panel creates a page of one of these kinds, or a folder. */
export type PanelKind = PageKind | 'folder';

export const PANEL_KINDS: { id: PanelKind; icon: IconName; label: string; desc: string }[] = [
  { id: 'doc', icon: 'doc', label: 'Page', desc: 'Write freely: text, lists & to-dos' },
  { id: 'journal', icon: 'journal', label: 'Journal', desc: 'Dated entries from a template' },
  { id: 'board', icon: 'board', label: 'Board', desc: 'Kanban columns & cards' },
  { id: 'gantt', icon: 'gantt', label: 'Gantt', desc: 'Tasks on a timeline' },
  { id: 'social', icon: 'social', label: 'Social', desc: 'Ideas and drafts over the month ahead' },
  { id: 'folder', icon: 'folder', label: 'Folder', desc: 'Group pages in the sidebar' },
];
