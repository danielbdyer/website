// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { sameLoc, useStore, type Loc } from '../../store';
import { WEEKDAYS, type BlockType, type List, type RoutineDay } from '../../types';

/** A block type offered in the slash menu, with the keywords that match it. */
export interface TypeOption {
  type: BlockType;
  label: string;
  keywords: string;
}

export const TYPE_OPTIONS: TypeOption[] = [
  { type: 'todo', label: 'To-do', keywords: 'todo task check' },
  { type: 'bullet', label: 'Bulleted list', keywords: 'bullet list ul' },
  { type: 'number', label: 'Numbered list', keywords: 'number numbered ordered list ol 1.' },
  { type: 'toggle', label: 'Toggle list', keywords: 'toggle collapse dropdown' },
  { type: 'h1', label: 'Heading 1', keywords: 'h1 heading title big' },
  { type: 'h2', label: 'Heading 2', keywords: 'h2 heading subtitle' },
  { type: 'text', label: 'Text', keywords: 'text plain paragraph' },
  { type: 'rule', label: 'Divider', keywords: 'divider rule hr line separator ---' },
];

/** Offered only on the goals page. */
export const GOAL_OPTION: TypeOption = {
  type: 'goal',
  label: 'Goal',
  keywords: 'goal objective aim',
};
/** Offered on a doc or list page that has no calendar yet. */
export const CALENDAR_OPTION: TypeOption = {
  type: 'calendar',
  label: 'Calendar',
  keywords: 'calendar month dates days schedule',
};

/** Lengths the handle menu offers for a to-do; picking the current one clears it. */
export const TAKES = [15, 30, 60, 120, 240];

/** The week's days as short chips for the handle menu; the weekend is one. */
export const DAY_CHIPS: { day: RoutineDay; label: string }[] = [
  ...WEEKDAYS.map((w) => ({ day: w.key as RoutineDay, label: w.label.slice(0, 3) })),
  { day: 'weekend', label: 'Wknd' },
];

/** Returns where blocks sent to a page go: for a board, its first column, or null if it has none. */
function pageLoc(l: List): Loc | null {
  if (l.kind !== 'board') return { kind: 'list', listId: l.id };
  const first = l.columns?.[0];
  return first ? { kind: 'column', listId: l.id, columnId: first.id } : null;
}

/**
 * Returns where the handle menu can move a block: the week's Notes section (for anything not yet on
 * a day) and every page that holds items, except the block's current location.
 */
export function destinations(from: Loc): { label: string; loc: Loc }[] {
  const notes: Loc = { kind: 'day', day: 'notes' };
  const week = sameLoc(from, notes) ? [] : [{ label: 'This Week', loc: notes }];
  const pages = useStore.getState().data.lists.flatMap((l) => {
    if (l.kind === 'journal' || l.kind === 'gantt' || l.kind === 'social') return [];
    if ('listId' in from && from.listId === l.id) return [];
    const loc = pageLoc(l);
    return loc ? [{ label: l.name, loc }] : [];
  });
  return [...week, ...pages];
}
