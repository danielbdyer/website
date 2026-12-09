// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { importWeekMeetings } from '../../calendar';
import {
  blockMinutes,
  dayLoad,
  DEFAULT_DAY_HOURS,
  formatMinutes,
  totalMinutes,
} from '../../capacity';
import { describeBalance, goalBalance, goalById, goals as goalsOf } from '../../goals';
import { useStore } from '../../store';
import type { AppData, Week } from '../../types';
import {
  canStartNextWeek,
  carryCount,
  formatWeekRange,
  formatWeekShort,
  isWeekend,
  nextWeekStart,
  reviewStats,
} from '../../week';
import { DAY_LABEL, DAY_SHORT, dayKeyForToday, weekBegun, weeksLabel } from '../days';
import { archivedWeek, notesToTriage } from '../find';
import { allItems, type FoundBlock } from '../places';
import { str, toolError, type ToolSpec } from '../spec';
import { plain, shortId } from '../words';

/** How much room today has left, as the walk-through says it. */
function freeToday(free: number): string {
  if (free > 0) return `${formatMinutes(free)} free`;
  return free === 0 ? 'no room left' : `no room left (over by ${formatMinutes(-free)})`;
}

/** How much room today has, for the walk-through. */
function roomToday(data: AppData): string {
  if (!weekBegun())
    return 'Next week is on the board ahead of time, so every day of it is still open.';
  const today = dayKeyForToday();
  if (today === 'weekend') return 'It is the weekend, so nothing is timed today.';
  const capacity = (data.settings.dayHours ?? DEFAULT_DAY_HOURS) * 60;
  const free = capacity - totalMinutes(dayLoad(data.week.days[today]));
  return `${DAY_LABEL[today]} has ${freeToday(free)}.`;
}

function staleLine(data: AppData, f: FoundBlock, i: number): string {
  const b = f.block;
  const goal = goalById(data, b.goalId);
  const { minutes } = blockMinutes(b);
  const bits = [
    weeksLabel(carryCount(b)),
    f.where,
    minutes ? formatMinutes(minutes) : null,
    goal ? `goal: ${goal.label}` : null,
  ].filter(Boolean);
  return `${i + 1}. "${plain(b.text)}" · ${bits.join(' · ')} (id ${shortId(b.id)})`;
}

function reviewState(w: Week, isLast: boolean): string {
  if (w.reviewed) return 'reviewed';
  return isLast ? 'review still open' : 'not reviewed';
}

/** What is still waiting in Notes after last week, with how long each item has been carried. */
function waitingLines(): string[] {
  const waiting = notesToTriage();
  if (waiting.length === 0) return ['Nothing is waiting in Notes.'];
  return [
    `Waiting in Notes (${waiting.length}):`,
    ...waiting.slice(0, 12).map((b) => {
      const age = carryCount(b);
      return `- ${plain(b.text)}${age ? ` · ${weeksLabel(age)}` : ''} (id ${shortId(b.id)})`;
    }),
    ...(waiting.length > 12
      ? [`… and ${waiting.length - 12} more; get_items with where=Notes lists them all.`]
      : []),
    'Place each with move_item (a day, Icebox or a page), complete_item or delete_item; finish_review closes the review.',
  ];
}

export const getStaleTool: ToolSpec = {
  name: 'get_stale',
  description:
    'The items that keep getting pushed: open to-dos on the week that have rolled over at least once, longest-carried first, each with where it sits, its estimate, its goal and its id, plus how much room today has. Made for a walk-through: for each one, do it today (move_item to today, or complete_item), pick a day (move_item), park it (move_item to Icebox or a page), or drop it (delete_item).',
  inputSchema: {
    type: 'object',
    properties: {
      weeks: {
        type: 'number',
        description: 'Only items carried at least this many weeks. Defaults to 1.',
      },
      limit: { type: 'number', description: 'How many to list. Defaults to 20.' },
    },
  },
  annotations: { readOnlyHint: true, untrustedContentHint: true },
  execute: ({ weeks, limit }) => {
    const min = Math.max(1, Math.floor(Number(weeks) || 1));
    const max = Math.max(1, Math.floor(Number(limit) || 20));
    const { data } = useStore.getState();
    const stale = allItems()
      .filter((f) => f.block.type === 'todo' && !f.block.done && carryCount(f.block) >= min)
      .toSorted((a, b) => carryCount(b.block) - carryCount(a.block));
    if (stale.length === 0) {
      return min === 1
        ? 'Nothing on the week has been carried over. Nothing to triage.'
        : `Nothing on the week has been carried ${min} weeks or more.`;
    }
    return [
      `${stale.length} item${stale.length === 1 ? '' : 's'} you keep pushing (carried ${min === 1 ? 'at least once' : `${min}+ weeks`}), longest first:`,
      ...stale.slice(0, max).map((f, i) => staleLine(data, f, i)),
      ...(stale.length > max ? [`… and ${stale.length - max} more; raise limit to see them.`] : []),
      roomToday(data),
      'Go one at a time: say what it is and how long it has waited, then ask. Do it today → move_item to today (complete_item if it is already done); pick a day → move_item; park it → move_item to Icebox or a page; drop it → delete_item. Never change anything without an answer.',
    ].join('\n');
  },
};

export const getReviewTool: ToolSpec = {
  name: 'get_review',
  description:
    'Read the weekly review: how a past week went (to-dos done, carried and finished, by day) and, for last week, what is still waiting in Notes with how many weeks each item has rolled over and its id. Use it to sum up the week or before triaging with move_item, complete_item and delete_item.',
  inputSchema: {
    type: 'object',
    properties: {
      week: {
        type: 'string',
        description: 'A date inside the week, as YYYY-MM-DD. Leave out for last week.',
      },
    },
  },
  annotations: { readOnlyHint: true, untrustedContentHint: true },
  execute: ({ week }) => {
    const w = archivedWeek(str(week));
    const { data } = useStore.getState();
    const { archive } = data;
    const isLast = w.id === archive[0].id;
    const s = reviewStats(w);
    const goalList = goalsOf(data);
    const earlier = archive.slice(archive.findIndex((x) => x.id === w.id) + 1);
    const done = s.doneByDay.flatMap((g) =>
      g.blocks.map((b) => `${plain(b.text)} (${DAY_SHORT[g.key]})`),
    );
    return [
      `Week of ${formatWeekShort(w.start)} (${formatWeekRange(w.start)}) · ${reviewState(w, isLast)}`,
      `Done ${s.done} · carried ${s.carried} · finished ${s.finished === null ? 'n/a' : `${s.finished}%`}` +
        (s.bestDay ? ` · best day ${DAY_LABEL[s.bestDay]}` : ''),
      'By day: ' + s.days.map((d) => `${DAY_SHORT[d.key]} ${d.done}/${d.total}`).join(', '),
      ...(goalList.length > 0
        ? ['Goals: ' + describeBalance(goalBalance(goalList, w, earlier), 'that week')]
        : []),
      ...(done.length > 0
        ? [
            `Done: ${done.slice(0, 8).join('; ')}${done.length > 8 ? `; +${done.length - 8} more` : ''}`,
          ]
        : []),
      ...(isLast ? waitingLines() : []),
    ].join('\n');
  },
};

export const finishReviewTool: ToolSpec = {
  name: 'finish_review',
  description:
    'Close last week\'s review: mark it reviewed and put the review sheet away. Whatever is still in Notes stays there, so this also serves as "carry everything over" when the user has no time to triage.',
  inputSchema: { type: 'object', properties: {} },
  execute: () => {
    const w = useStore.getState().data.archive.at(0);
    if (!w) throw toolError('There is no past week to review yet.');
    const label = `the week of ${formatWeekShort(w.start)}`;
    if (w.reviewed) {
      useStore.getState().setReviewOpen(false);
      return `The review of ${label} was already finished.`;
    }
    const waiting = notesToTriage().length;
    useStore.getState().markReviewed(w.id);
    useStore.getState().setReviewOpen(false);
    return `Finished the review of ${label}. ${waiting === 0 ? 'Notes is clear.' : `${waiting} item${waiting === 1 ? '' : 's'} stay in Notes.`}`;
  },
};

export const startNextWeekTool: ToolSpec = {
  name: 'start_next_week',
  description:
    "On a Saturday or Sunday, close the week early instead of waiting for Monday: this week goes to the archive, next week takes the board, and the review comes up with every unfinished to-do (the weekend's too) waiting in Notes. Use it when the user wants to review the week or triage and plan next week over the weekend. Then get_review lists what is waiting, move_item, complete_item and delete_item place each item, and finish_review closes the review.",
  inputSchema: { type: 'object', properties: {} },
  annotations: { consequentialHint: true },
  execute: () => {
    const { data } = useStore.getState();
    const now = new Date();
    if (!isWeekend(now)) {
      throw toolError(
        `It is ${DAY_LABEL[dayKeyForToday()]}, so the week is still running; it rolls over on its own on Monday. Next week can be started early on Saturday or Sunday.`,
      );
    }
    if (data.week.start >= nextWeekStart(now)) {
      throw toolError(
        `Next week (the week of ${formatWeekShort(data.week.start)}) is already on the board. get_review shows what is waiting in Notes.`,
      );
    }
    if (!canStartNextWeek(data, now) || !useStore.getState().startNextWeek()) {
      throw toolError(
        'The week on the board is behind the calendar. Reload the page so it catches up, then ask again.',
      );
    }
    const after = useStore.getState().data;
    if (after.settings.calendar) void importWeekMeetings(false);
    useStore.getState().setReviewOpen(true);
    const waiting = notesToTriage().length;
    return (
      `Started the week of ${formatWeekShort(after.week.start)}. The week of ${formatWeekShort(data.week.start)} is archived and its review is open` +
      (after.settings.calendar ? "; next week's meetings are being imported" : '') +
      `. ${waiting === 0 ? 'Nothing is waiting in Notes.' : `${waiting} to-do${waiting === 1 ? '' : 's'} waiting in Notes to triage: get_review lists them; move_item, complete_item and delete_item place each; finish_review closes the review.`}`
    );
  },
};
