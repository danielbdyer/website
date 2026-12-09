// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { canHoldCalendar, holdsCalendar } from '../../months';
import { useStore, type Loc } from '../../store';
import type { Block } from '../../types';

/**
 * True on a social page. There a post is one piece of writing, so a paste of several paragraphs
 * stays one block with line breaks; elsewhere each line becomes a block. A day on a page's calendar
 * is not a social page.
 */
export function useOnSocialPage(loc?: Loc): boolean {
  return useStore((s) => {
    if (loc?.kind !== 'list' && loc?.kind !== 'schedule') return false;
    return s.data.lists.find((l) => l.id === loc.listId)?.kind === 'social';
  });
}

/** True when a calendar block can be added: on a doc or list page that has no calendar yet. */
export function useCalendarOffered(loc?: Loc): boolean {
  return useStore((s) => {
    if (loc?.kind !== 'list') return false;
    const list = s.data.lists.find((l) => l.id === loc.listId);
    return !!list && canHoldCalendar(list) && !holdsCalendar(list.items);
  });
}

/** The routine a to-do is an instance of, if it repeats. */
export const useRoutine = (block: Block) =>
  useStore((s) =>
    block.routineId ? s.data.routines.find((r) => r.id === block.routineId) : undefined,
  );
