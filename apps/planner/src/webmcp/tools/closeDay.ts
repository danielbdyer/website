// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import type { DayKey, List } from '../../types';
import { toISODate } from '../../week';
import { DAY_LABEL, dayKeyForToday, nextDay, weekBegun } from '../days';
import {
  allItems,
  findItem,
  openEntry,
  resolvePlace,
  type FoundBlock,
  type Place,
} from '../places';
import { str, toolError, type ToolSpec } from '../spec';
import { esc, plain } from '../words';

const RESTS = new Set(['tomorrow', 'notes', 'keep']);

/** A day being closed: what was done, what moves, what stays, and the journal line. */
interface Closing {
  label: string;
  finished: FoundBlock[];
  open: FoundBlock[];
  stays: FoundBlock[];
  toKey: DayKey | null;
  weekEnds: boolean;
  mode: string;
  journalPage?: List;
  line: string;
  going: boolean;
}

/** Where the rest of a day's open to-dos go: the next day, or Notes once the week is ending. */
function restingDay(mode: string, weekEnds: boolean, dayKey: DayKey): DayKey | null {
  if (mode === 'keep') return null;
  return mode === 'notes' || weekEnds ? 'notes' : nextDay(dayKey);
}

const names = (fs: FoundBlock[]) => fs.map((f) => `"${plain(f.block.text)}"`).join(', ');

function movedLine(c: Closing): string {
  if (c.open.length === 0) return '- Nothing left to move';
  if (c.toKey)
    return `- ${c.going ? 'Moved' : 'Move'} ${c.open.length} to ${DAY_LABEL[c.toKey]}: ${names(c.open)}${c.weekEnds && c.mode === 'tomorrow' ? ' (the week is ending, so they wait in Notes)' : ''}`;
  return `- ${c.open.length} open to-do${c.open.length === 1 ? ' stays' : 's stay'} on ${c.label}: ${names(c.open)}`;
}

function journalLines(c: Closing): string[] {
  if (c.journalPage)
    return [
      `- ${c.going ? 'Opened' : 'Open'} today's entry in ${c.journalPage.name}${c.line ? ` with "${c.line}"` : ''}`,
    ];
  return c.line ? ['- There is no journal page to write in (create_page can make one)'] : [];
}

/** What closing the day does, or would do. */
function closingLines(c: Closing): string[] {
  const { going, stays } = c;
  return [
    `${going ? 'Wrapped up' : 'Wrapping up'} ${c.label}:`,
    c.finished.length > 0
      ? `- ${going ? 'Checked off' : 'Check off'} ${names(c.finished)}`
      : '- Nothing new to check off',
    movedLine(c),
    ...(stays.length > 0
      ? [
          `- ${stays.length} meeting${stays.length === 1 ? '' : 's'} or repeating to-do${stays.length === 1 ? '' : 's'} stay put`,
        ]
      : []),
    ...journalLines(c),
  ];
}

function closeIt(c: Closing) {
  const store = useStore.getState();
  if (c.finished.length > 0)
    store.setDoneMany(
      c.finished.map((f) => f.ref),
      true,
    );
  if (c.toKey && c.open.length > 0)
    store.moveMany(
      c.open.map((f) => f.ref),
      { kind: 'day', day: c.toKey },
    );
  if (c.journalPage) {
    const entry = openEntry(c.journalPage.id, toISODate(new Date()));
    if (c.line) useStore.getState().addBlock(entry, esc(c.line), 'text');
    useStore.getState().setView({ name: 'list', listId: c.journalPage.id });
  }
}

export const closeDayTool: ToolSpec = {
  name: 'close_day',
  description:
    "Wrap up a day in one go: check off what the user says got done, move the day's remaining open to-dos to tomorrow (or Notes), and open today's journal entry, with a line in it if given. Meetings and repeating to-dos stay where they are. Without confirmed it only describes what it would do: read that back, ask, then call again with confirmed: true.",
  inputSchema: {
    type: 'object',
    properties: {
      done: {
        type: 'array',
        items: { type: 'string' },
        description: 'What got done, each by text or id, all on that day. Optional.',
      },
      rest: {
        type: 'string',
        enum: ['tomorrow', 'notes', 'keep'],
        description:
          "Where the rest of the day's open to-dos go. Defaults to tomorrow; on Friday and at the weekend that means Notes.",
      },
      day: {
        type: 'string',
        description:
          'The day to close: Monday…Friday, Weekend, today, tomorrow. Defaults to today.',
      },
      journal: {
        type: 'string',
        description:
          "A line for today's journal entry. Optional; the entry opens either way when there is a journal page.",
      },
      confirmed: {
        type: 'boolean',
        description: 'true to go ahead. Leave it out to get the plan read back first.',
      },
    },
  },
  annotations: { consequentialHint: true },
  execute: ({ done, rest, day, journal, confirmed }) => {
    const { data } = useStore.getState();
    const today = dayKeyForToday();
    if (!str(day).trim() && !weekBegun())
      throw toolError(
        'Next week is on the board ahead of time, so there is no today on it yet. Say which day to close.',
      );
    const place: Place = str(day).trim()
      ? resolvePlace(str(day))
      : { label: DAY_LABEL[today], loc: { kind: 'day', day: today } };
    if (place.loc?.kind !== 'day' || place.loc.day === 'notes')
      throw toolError('Say a day of the week: Monday…Friday, Weekend, today or tomorrow.');
    const dayKey = place.loc.day;
    const label = DAY_LABEL[dayKey];
    const mode = str(rest).trim().toLowerCase() || 'tomorrow';
    if (!RESTS.has(mode)) throw toolError('rest must be tomorrow, notes or keep.');

    const finished = (Array.isArray(done) ? done : []).map((q) => findItem(str(q), label));
    for (const f of finished)
      if (f.block.type !== 'todo')
        throw toolError(`"${plain(f.block.text)}" is not a to-do, so it cannot be checked off.`);
    const doneIds = new Set(finished.map((f) => f.ref.id));
    const todos = allItems(place).filter(
      (f) => f.block.type === 'todo' && !f.block.done && !doneIds.has(f.ref.id),
    );
    const weekEnds = dayKey === 'fri' || dayKey === 'weekend';
    const closing: Closing = {
      label,
      finished,
      open: todos.filter((f) => !f.block.eventId && !f.block.routineId),
      stays: todos.filter((f) => Boolean(f.block.eventId) || Boolean(f.block.routineId)),
      toKey: restingDay(mode, weekEnds, dayKey),
      weekEnds,
      mode,
      journalPage: data.lists.find((l) => l.kind === 'journal'),
      line: str(journal).trim(),
      going: confirmed === true,
    };
    const lines = closingLines(closing);
    if (!closing.going) {
      return [
        ...lines,
        'Read this back and ask. Call again with confirmed: true to do it; undo_last takes the whole thing back.',
      ].join('\n');
    }
    closeIt(closing);
    return lines.join('\n');
  },
};
