// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { canHoldCalendar, holdsCalendar } from '../months';
import { newBlock, useStore, type BlockRef, type Loc } from '../store';
import { DAY_KEYS, type Block, type DayKey, type JournalEntry, type List } from '../types';
import { toISODate } from '../week';
import { DAY_BY_NAME, DAY_LABEL, dayKeyForToday, isIsoDate, nextDay } from './days';
import { firstHits, toolError } from './spec';
import { ID_PREFIX_MIN, plain, shortId } from './words';

export interface Place {
  label: string;
  loc?: Loc;
  list?: List;
  /** Boards named without a column: every column, so lookups cover the whole board. */
  searchLocs?: { loc: Loc; label: string }[];
  /** Journals: the day asked for has no entry yet. Looking a place up never makes one; `openEntry` does, when something is about to be written. */
  missingEntry?: string;
}

const entriesOf = (listId: string): JournalEntry[] =>
  useStore.getState().data.lists.find((l) => l.id === listId)?.entries ?? [];

/** A new entry from the page's template, dated the day asked for. */
function startEntry(listId: string, day: string): JournalEntry | undefined {
  useStore.getState().addJournalEntry(listId);
  const entry = entriesOf(listId).at(0);
  if (entry && entry.date !== day) useStore.getState().updateEntryDate(listId, entry.id, day);
  return entry;
}

/** The journal's entry for a day, started from the page's template when there is none yet. */
export function openEntry(listId: string, day: string): Loc {
  const entry = entriesOf(listId).find((e) => e.date === day) ?? startEntry(listId, day);
  if (!entry) throw toolError(`Couldn't open the ${day} entry.`);
  return { kind: 'entry', listId, entryId: entry.id };
}

function placeNames(): string {
  const days = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Weekend',
    'Notes',
    'today',
  ];
  const pages = useStore.getState().data.lists.map((l) => l.name);
  return `days: ${days.join(', ')}; pages: ${pages.join(', ') || '(none)'}`;
}

const scheduleLoc = (listId: string, date: string): Loc => ({ kind: 'schedule', listId, date });

/** The days of a page's calendar that hold something, in date order, as places to look. */
const calendarDays = (list: List) =>
  Object.keys(list.schedule ?? {})
    .toSorted()
    .map((date) => ({ loc: scheduleLoc(list.id, date), label: `${list.name} · ${date}` }));

function boardPlace(list: List, column?: string): Place {
  const cols = list.columns ?? [];
  const col = column
    ? (cols.find((c) => c.name.toLowerCase() === column.trim().toLowerCase()) ??
      cols.find((c) => c.name.toLowerCase().includes(column.trim().toLowerCase())))
    : cols[0];
  if (!col)
    throw toolError(
      `Board "${list.name}" has no column "${column}". Columns: ${cols.map((c) => c.name).join(', ')}.`,
    );
  const colLoc = (c: { id: string; name: string }): Loc => ({
    kind: 'column',
    listId: list.id,
    columnId: c.id,
  });
  return {
    label: `${list.name} › ${col.name}`,
    loc: colLoc(col),
    list,
    searchLocs: column
      ? undefined
      : cols.map((c) => ({ loc: colLoc(c), label: `${list.name} › ${c.name}` })),
  };
}

function journalPlace(list: List, date?: string): Place {
  const named = date?.trim() ?? '';
  const day = named || toISODate(new Date());
  if (!isIsoDate(day)) throw toolError('date must be written as YYYY-MM-DD.');
  const entries = list.entries ?? [];
  const entryLoc = (id: string): Loc => ({ kind: 'entry', listId: list.id, entryId: id });
  const entry = entries.find((e) => e.date === day);
  const when = day === toISODate(new Date()) ? "today's entry" : day;
  // A day named: lookups cover its entry, and nothing when it has none yet.
  const onlyThatDay = entry ? undefined : [];
  return {
    label: `${list.name} (${when})`,
    list,
    ...(entry ? { loc: entryLoc(entry.id) } : { missingEntry: day }),
    // With no day named, lookups cover every entry; additions still go to today's.
    searchLocs: named
      ? onlyThatDay
      : entries.map((e) => ({ loc: entryLoc(e.id), label: `${list.name} (${e.date})` })),
  };
}

/**
 * A page that reads as a document. With a date, one day of its calendar; without, its lines, and
 * its days too for lookups, so an item on the calendar is found by name like any other.
 */
function docPlace(list: List, date?: string): Place {
  const own: Loc = { kind: 'list', listId: list.id };
  if (date?.trim()) {
    const day = date.trim();
    if (!isIsoDate(day)) throw toolError('date must be written as YYYY-MM-DD.');
    return { label: `${list.name} · ${day}`, loc: scheduleLoc(list.id, day), list };
  }
  const days = calendarDays(list);
  return {
    label: list.name,
    loc: own,
    list,
    searchLocs: days.length > 0 ? [{ loc: own, label: list.name }, ...days] : undefined,
  };
}

/** A page by what the user called it: its whole name, else part of it. */
function pageNamed(where: string, q: string): List {
  const { data } = useStore.getState();
  const exact = data.lists.filter((l) => l.name.toLowerCase() === q);
  const partial =
    exact.length > 0 ? exact : data.lists.filter((l) => l.name.toLowerCase().includes(q));
  if (partial.length > 1)
    throw toolError(
      `Several pages match "${where}": ${partial.map((l) => l.name).join(', ')}. Use the full name.`,
    );
  const list = partial.at(0);
  if (!list) throw toolError(`No day or page called "${where}". Choose from ${placeNames()}.`);
  return list;
}

/** A day of the week by name, or today, or tomorrow. */
function dayNamed(q: string): DayKey | undefined {
  if (q === 'today') return dayKeyForToday();
  if (q === 'tomorrow') return nextDay(dayKeyForToday());
  return DAY_BY_NAME[q];
}

/** Turn what the user said ("Tuesday", "today", "Icebox") into a place items live. Reads only: nothing is created. */
export function resolvePlace(where: string, column?: string, date?: string): Place {
  const q = where.trim().toLowerCase();
  if (!q) throw toolError(`Say where: ${placeNames()}.`);

  const dayKey = dayNamed(q);
  if (dayKey) return { label: DAY_LABEL[dayKey], loc: { kind: 'day', day: dayKey } };

  const list = pageNamed(where, q);
  const kind = list.kind ?? 'doc';
  if (kind === 'gantt') return { label: list.name, list };
  if (kind === 'board') return boardPlace(list, column);
  if (kind === 'journal') return journalPlace(list, date);
  if (kind === 'social') {
    // Posts live in the lanes or on days; lookups cover both, additions go to the lanes.
    const lanes: Loc = { kind: 'list', listId: list.id };
    return {
      label: list.name,
      loc: lanes,
      list,
      searchLocs: [{ loc: lanes, label: `${list.name} › lanes` }, ...calendarDays(list)],
    };
  }
  return docPlace(list, date);
}

/**
 * An item on a day of a page shows on the page's calendar, so a page without one gets a calendar at
 * its end when the first dated item lands. True when one was added; reads the page afresh, so several
 * items in one call add it once.
 */
export function ensureCalendar(listId: string): boolean {
  const list = useStore.getState().data.lists.find((l) => l.id === listId);
  if (!list || !canHoldCalendar(list) || holdsCalendar(list.items)) return false;
  useStore
    .getState()
    .insertBlocks({ kind: 'list', listId }, undefined, [newBlock('calendar')], undefined, false);
  return true;
}

export const calendarNote = (names: string[]): string =>
  names.length > 0
    ? ` ${names.join(', ')} had no calendar, so one went in at the end of the page.`
    : '';

/** Same container, compared by value. */
export const sameLocLoose = (a: Loc, b: Loc) => JSON.stringify(a) === JSON.stringify(b);

export function blocksAt(loc: Loc): Block[] {
  const { data } = useStore.getState();
  if (loc.kind === 'day') return data.week.days[loc.day];
  const list = data.lists.find((l) => l.id === loc.listId);
  if (!list) return [];
  if (loc.kind === 'entry') return list.entries?.find((e) => e.id === loc.entryId)?.blocks ?? [];
  if (loc.kind === 'template') return list.template ?? [];
  if (loc.kind === 'column') return list.columns?.find((c) => c.id === loc.columnId)?.blocks ?? [];
  if (loc.kind === 'schedule') return list.schedule?.[loc.date] ?? [];
  return list.items;
}

export interface FoundBlock {
  ref: BlockRef;
  block: Block;
  where: string;
}

/** Every block in a container, each followed by the blocks nested under it. */
export function walk(blocks: Block[], loc: Loc, where: string, parentId?: string): FoundBlock[] {
  return blocks.flatMap((b) => [
    { ref: { id: b.id, loc, parentId }, block: b, where },
    ...(b.children?.length ? walk(b.children, loc, where, b.id) : []),
  ]);
}

/** Every item in the week, or in one place. */
export function allItems(place?: Place): FoundBlock[] {
  if (place?.searchLocs) {
    return place.searchLocs.flatMap(({ loc, label }) => walk(blocksAt(loc), loc, label));
  }
  if (place?.loc) return walk(blocksAt(place.loc), place.loc, place.label);
  return DAY_KEYS.flatMap((day) => {
    const loc: Loc = { kind: 'day', day };
    return walk(blocksAt(loc), loc, DAY_LABEL[day]);
  });
}

/** Find one item by text (or short id); ambiguity and misses come back as instructions. */
export function findItem(item: string, where?: string): FoundBlock {
  const place = where ? resolvePlace(where) : undefined;
  return pickItem(
    item,
    allItems(place),
    place ? `on ${place.label}` : 'this week',
    place ? '' : ' Pages are searched only when you name one with "where".',
  );
}

/** One item out of a pool: by its whole id, its exact text, the start of its id, then part of its text. */
export function pickItem(item: string, pool: FoundBlock[], scope: string, hint = ''): FoundBlock {
  const q = item.trim();
  if (!q) throw toolError('Say which item, by its text or the id from get_items.');
  const lower = q.toLowerCase();
  const hits = firstHits(
    () => pool.filter((f) => f.block.id === q),
    () => pool.filter((f) => plain(f.block.text).toLowerCase() === lower),
    () => (lower.length >= ID_PREFIX_MIN ? pool.filter((f) => f.block.id.startsWith(lower)) : []),
    () => pool.filter((f) => plain(f.block.text).toLowerCase().includes(lower)),
  );
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    const list = hits
      .slice(0, 6)
      .map((f) => `"${plain(f.block.text)}" (${f.where}, id ${shortId(f.block.id)})`)
      .join('; ');
    throw toolError(
      `"${q}" matches ${hits.length} items: ${list}. Use more of the text, the id, or say where it is.`,
    );
  }
  const sample = pool
    .slice(0, 8)
    .map((f) => `"${plain(f.block.text)}"`)
    .join(', ');
  throw toolError(
    `No item matching "${q}" ${scope}. ${pool.length > 0 ? `Items there: ${sample}${pool.length > 8 ? ', …' : ''}.` : 'It is empty.'}${hint}`,
  );
}
