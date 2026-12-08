// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { canHoldCalendar, holdsCalendar } from '../../months';
import { useStore, type Loc } from '../../store';
import type { Block } from '../../types';

/**
 * On a social page a post is one piece of writing, in a lane or on a day, so a paste of several
 * paragraphs stays one block with line breaks; everywhere else the lines become items, the way a
 * brain dump wants. A day on a page's calendar is not a social page.
 */
export function useOnSocialPage(loc?: Loc): boolean {
  return useStore((s) => {
    if (loc?.kind !== 'list' && loc?.kind !== 'schedule') return false;
    return s.data.lists.find((l) => l.id === loc.listId)?.kind === 'social';
  });
}

/** A calendar block is offered on a page that reads as a document, until the page has one. */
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
