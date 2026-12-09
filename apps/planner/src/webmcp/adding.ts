// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { formatMinutes, parseMinutes } from '../capacity';
import { canHoldCalendar, holdsCalendar } from '../months';
import { newBlock, useStore, type Loc } from '../store';
import type { Block, List } from '../types';
import { dealAcross, weekdaysAhead } from '../week';
import { DAY_LABEL } from './days';
import { resolveGoal } from './find';
import { openEntry, resolvePlace, type Place } from './places';
import { str, toolError, type Args } from './spec';
import { BLOCK_TYPE, esc, plain, shortId } from './words';

export interface PreparedBlock {
  loc: Loc;
  parentId?: string;
  block: Block;
  label: string;
  goalName?: string;
  /** Filed under its goal on the goals page rather than on a day or page. */
  underGoal: boolean;
  /** The page it lands on, when it is a page. */
  list?: List;
  /** A journal day with no entry yet: `landing` starts it once everything in the call has been checked. */
  entryDay?: string;
}

/** Where a prepared item goes, starting the journal entry it was waiting on. Call only once nothing can fail any more. */
export function landing(p: PreparedBlock): Loc {
  return p.entryDay && p.list ? openEntry(p.list.id, p.entryDay) : p.loc;
}

/** Whether a place reads as a document: a page that can hold goals and a calendar. */
const isDocPage = (place: Place, loc: Loc): place is Place & { list: List } =>
  loc.kind === 'list' && !!place.list && canHoldCalendar(place.list);

/** The place an item of this kind is going, refused when the kind does not belong there. */
function checkPlace(place: Place, kind: Block['type']): Loc {
  // A journal day with no entry yet: its entry is started only once the whole call checks out.
  const loc: Loc | undefined =
    place.missingEntry && place.list
      ? { kind: 'entry', listId: place.list.id, entryId: '' }
      : place.loc;
  if (!loc) throw toolError(`"${place.label}" is a timeline. Use add_task for it.`);
  if (place.list?.kind === 'social')
    throw toolError(
      `"${place.label}" is a social media page. Use add_post for it: it takes the stage, the platforms and the day.`,
    );
  if (kind === 'goal' && !isDocPage(place, loc)) {
    throw toolError(
      'A goal goes on a page that reads as a document, not on a day of the week, a board or a journal. Name the page with where.',
    );
  }
  if (kind === 'calendar') {
    if (!isDocPage(place, loc))
      throw toolError(
        'A calendar goes on a page that reads as a document, not on a day of the week, a board or a journal.',
      );
    if (holdsCalendar(place.list.items))
      throw toolError(
        `"${place.list.name}" already has a calendar; items given a date land on it.`,
      );
  }
  return loc;
}

/** Check one item's fields and work out where it goes; nothing is added yet. */
export function prepareAdd(a: Args, fallbackWhere = ''): PreparedBlock {
  const t = str(a.text).trim();
  const kind = BLOCK_TYPE[str(a.type).trim().toLowerCase() || 'todo'];
  if (!kind)
    throw toolError(
      'type must be one of todo, bullet, number, heading, text, divider, calendar, goal.',
    );
  if (!t && kind !== 'rule' && kind !== 'calendar') throw toolError('Give the item some text.');
  if (kind === 'calendar' && str(a.date).trim())
    throw toolError(
      'A calendar goes on the page itself, not on a day: leave date out. Items given a date then land on it.',
    );
  const place = resolvePlace(
    str(a.where).trim() || fallbackWhere,
    str(a.column) || undefined,
    str(a.date) || undefined,
  );
  const loc = checkPlace(place, kind);
  const est = str(a.estimate).trim();
  const minutes = est ? parseMinutes(est) : undefined;
  if (est && !minutes)
    throw toolError('estimate should be a length of time, such as 30m, 2h, or 1h30.');
  const g = str(a.goal).trim() ? resolveGoal(str(a.goal)) : undefined;
  // On the goal's own page, an item for it goes under that goal; it reaches the week only when moved there.
  const underGoal = !!g && loc.kind === 'list' && loc.listId === g.pageId;
  const block: Block = {
    ...newBlock(kind, esc(t)),
    ...(minutes ? { minutes } : {}),
    ...(g ? { goalId: g.id } : {}),
  };
  return {
    loc,
    parentId: underGoal ? g.id : undefined,
    block,
    label: place.label,
    goalName: g?.label,
    underGoal,
    list: place.list,
    entryDay: place.missingEntry,
  };
}

/** The page a prepared item's calendar day belongs to, when it lands on one. */
export const calendarPageOf = (p: PreparedBlock): List | undefined =>
  p.loc.kind === 'schedule' && p.list && canHoldCalendar(p.list) ? p.list : undefined;

export const describeAdded = (p: PreparedBlock) =>
  `"${plain(p.block.text)}"${p.block.minutes ? ` (${formatMinutes(p.block.minutes)})` : ''}${p.goalName && !p.underGoal ? ` [goal: ${p.goalName}]` : ''} (id ${shortId(p.block.id)})`;

/**
 * Where `count` items land when no day or page was named: weekdays still ahead this week,
 * picked at random and spread evenly, so a brain dump fills the week instead of piling up
 * in Notes. On a weekend, once the week is the one ending, they wait in Notes for Monday.
 */
export function unplacedDays(
  count: number,
  what = count === 1 ? 'it was' : 'they were',
): { where: string[]; note: string } {
  const ahead = weekdaysAhead(useStore.getState().data.week.start);
  if (ahead.length === 0) {
    return {
      where: Array.from({ length: count }, () => 'Notes'),
      note: `No day was named and none of this week's weekdays is left, so ${what.replace(/ (was|were)$/, '')} went to Notes; start next week to spread things over its days.`,
    };
  }
  const names = ahead.map((d) => DAY_LABEL[d]);
  return {
    where: dealAcross(ahead, count).map((d) => DAY_LABEL[d]),
    note: `No day was named, so ${what} ${spreadNote(names, count)}.`,
  };
}

function spreadNote(names: string[], count: number): string {
  if (names.length === 1) return `put on ${names[0]}, the only weekday left`;
  return count === 1
    ? 'put on a weekday still ahead, picked at random'
    : `spread at random across the weekdays still ahead (${names.join(', ')})`;
}
