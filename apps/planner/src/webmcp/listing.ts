// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { DEFAULT_DAY_HOURS } from '../capacity';
import { canHoldCalendar } from '../months';
import { useStore, type Loc } from '../store';
import {
  DAY_KEYS,
  type AppData,
  type Block,
  type DayKey,
  type GanttTask,
  type List,
} from '../types';
import { cardMeta } from './boards';
import { DAY_LABEL } from './days';
import { describe, loadNote } from './describe';
import { allItems, walk, type FoundBlock, type Place } from './places';
import { listSocial } from './posts';
import { MAX_OUTPUT, shortId } from './words';

/** Where a timeline was planned from, when it was planned from a board. */
function plannedFrom(list: List): string {
  if (list.workback?.start) return ` (planned forward from ${list.workback.start})`;
  return list.workback?.due ? ` (workback due ${list.workback.due})` : '';
}

function listGantt(list: List): string {
  const tasks = list.tasks ?? [];
  const names = new Map(tasks.map((t) => [t.id, t.name]));
  const after = (t: GanttTask) => {
    const deps = (t.dependsOn ?? []).flatMap((id) => {
      const name = names.get(id);
      return name ? [name] : [];
    });
    return deps.length > 0 ? `, after ${deps.map((n) => `"${n}"`).join(', ')}` : '';
  };
  const head = `${list.name}${plannedFrom(list)} tasks:\n`;
  return tasks.length > 0
    ? head +
        tasks
          .map((t) => `- ${t.name}: ${t.start} → ${t.end}${after(t)} (id ${shortId(t.id)})`)
          .join('\n')
    : `${list.name} has no tasks yet.`;
}

function listBoard(list: List): string {
  const column = (blocks: Block[]) =>
    blocks.map((b) => `${describe(b)}${cardMeta(list, b)} (${shortId(b.id)})`).join(' · ') ||
    '(empty)';
  return (
    `${list.name} board:\n` +
    (list.columns ?? []).map((c) => `${c.name}: ${column(c.blocks)}`).join('\n')
  );
}

function listJournal(list: List): string {
  const entries = (list.entries ?? []).slice(0, 5);
  return (
    `${list.name}, newest entries:\n` +
    entries.map((e) => `${e.date}: ${e.blocks.map(describe).join(' · ') || '(empty)'}`).join('\n')
  );
}

const itemLine = (f: FoundBlock) =>
  `${f.ref.parentId ? '  ' : ''}${describe(f.block)} (id ${shortId(f.block.id)})`;

/** Lists a page that has a calendar: its items, then the calendar's items by date. */
function listCalendarPage(list: List, loc: Loc): string {
  const own = walk(list.items, loc, list.name);
  const days = Object.entries(list.schedule ?? {})
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(
      ([date, bs]) => `${date}: ${bs.map((b) => `${describe(b)} (${shortId(b.id)})`).join(' · ')}`,
    );
  return `${list.name}:\n${own.map(itemLine).join('\n') || '(nothing besides the calendar)'}\nOn its calendar:\n${days.join('\n')}`;
}

export function listPlace(place: Place): string {
  const list = place.list;
  if (list && (list.kind ?? 'doc') === 'gantt') return listGantt(list);
  if (list?.kind === 'social') return listSocial(list);
  if (list?.kind === 'board' && place.searchLocs) return listBoard(list);
  if (list?.kind === 'journal') return listJournal(list);
  if (
    list &&
    canHoldCalendar(list) &&
    place.loc?.kind === 'list' &&
    Object.keys(list.schedule ?? {}).length > 0
  ) {
    return listCalendarPage(list, place.loc);
  }
  const items = allItems(place);
  return items.length > 0
    ? `${place.label}:\n` + items.map(itemLine).join('\n')
    : `${place.label} is empty.`;
}

interface DayLine {
  day: DayKey;
  line: string;
  short: boolean;
}

/**
 * Fits the week into MAX_OUTPUT. While it is too long, the longest day is replaced by a count of its
 * items and the get_items call that lists them, so no day is cut off or looks empty.
 */
function fitWeek(
  data: AppData,
  first: string,
  days: DayLine[],
  head: (day: DayKey) => string,
): DayLine[] {
  const size = first.length + days.reduce((n, d) => n + d.line.length + 1, 0);
  if (size <= MAX_OUTPUT) return days;
  const longest = days
    .filter((d) => !d.short)
    .toSorted((a, b) => b.line.length - a.line.length)
    .at(0);
  if (!longest) return days;
  const items = data.week.days[longest.day];
  const open = items.filter((b) => b.type === 'todo' && !b.done).length;
  const counted: DayLine = {
    day: longest.day,
    line: `${head(longest.day)}: ${items.length} item${items.length === 1 ? '' : 's'}, ${open} open; get_items with where: "${DAY_LABEL[longest.day]}" lists them`,
    short: true,
  };
  return fitWeek(
    data,
    first,
    days.map((d) => (d === longest ? counted : d)),
    head,
  );
}

export function listWeek(): string {
  const { data } = useStore.getState();
  const first = `Week of ${data.week.start}:`;
  const capacity = (data.settings.dayHours ?? DEFAULT_DAY_HOURS) * 60;
  const head = (day: DayKey) =>
    `${DAY_LABEL[day]}${day === 'notes' ? '' : loadNote(data.week.days[day], day === 'weekend' ? null : capacity)}`;
  const days = DAY_KEYS.map((day) => {
    const items = data.week.days[day];
    return {
      day,
      line: `${head(day)}: ${items.length > 0 ? items.map((b) => `${describe(b)} (${shortId(b.id)})`).join(' · ') : '—'}`,
      short: false,
    };
  });
  return [first, ...fitWeek(data, first, days, head).map((d) => d.line)].join('\n');
}
