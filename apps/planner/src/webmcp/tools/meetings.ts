// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import {
  dayLoad,
  DEFAULT_DAY_HOURS,
  formatMinutes,
  parseMinutes,
  totalMinutes,
} from '../../capacity';
import { newBlock, useStore } from '../../store';
import type { Block, DayKey } from '../../types';
import { DAY_LABEL, dayKeyForToday, roomLeft, WEEK_ORDER, weekBegun } from '../days';
import { allItems, type FoundBlock } from '../places';
import { firstHits, groupBy, str, toolError, type ToolSpec } from '../spec';
import { esc, plain } from '../words';

const dayOf = (f: FoundBlock): DayKey | null =>
  f.ref.loc.kind === 'day' && f.ref.loc.day !== 'notes' ? f.ref.loc.day : null;

const meetingList = (fs: FoundBlock[]) =>
  fs.map((f) => `"${plain(f.block.text)}" (${f.where})`).join('; ');

/** Named meetings are matched among the meetings only, so a "Prep: …" item never shadows the meeting it is for. */
function meetingByText(q: string, all: FoundBlock[], everything: FoundBlock[]): FoundBlock {
  const lower = q.trim().toLowerCase();
  const hits = firstHits(
    () => all.filter((f) => f.block.id === q || f.block.id.startsWith(lower)),
    () => all.filter((f) => plain(f.block.text).toLowerCase() === lower),
    () => all.filter((f) => plain(f.block.text).toLowerCase().includes(lower)),
  );
  if (hits.length === 1) return hits[0];
  if (hits.length > 1)
    throw toolError(
      `"${q}" matches ${hits.length} meetings: ${meetingList(hits)}. Use more of the text or the id.`,
    );
  const other = everything.find((f) => plain(f.block.text).toLowerCase().includes(lower));
  throw toolError(
    other
      ? `"${plain(other.block.text)}" is not an imported meeting; add_items can add prep for it by hand.`
      : `No meeting matching "${q}" this week. Meetings: ${meetingList(all)}.`,
  );
}

const title = (b: Block) =>
  plain(b.text)
    .replace(/^\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*/i, '')
    .trim() || 'meeting';

interface Plan {
  f: FoundBlock;
  day: DayKey;
  target: DayKey;
  title: string;
  note: string;
}

/** The day a meeting's prep goes on, and a note when that is not the day asked for. */
function prepDay(day: DayKey, idx: number, todayIdx: number, mode: string) {
  if (mode !== 'day before') return { target: day, note: '' };
  if (idx === 0)
    return { target: day, note: ' (the week starts on Monday, so it stays on the day)' };
  if (idx - 1 < todayIdx)
    return { target: day, note: ' (the day before has passed, so it goes on the day)' };
  return { target: WEEK_ORDER[idx - 1], note: '' };
}

/** Where one meeting's prep goes, or why it gets none. */
function planPrep(
  f: FoundBlock,
  todayIdx: number,
  prepped: Set<string>,
  mode: string,
): { plan?: Plan; skipped?: string } {
  const day = dayOf(f)!;
  const t = title(f.block);
  const idx = WEEK_ORDER.indexOf(day);
  if (idx < todayIdx) return { skipped: `"${t}" on ${DAY_LABEL[day]} has already happened` };
  if (f.block.eventId && prepped.has(f.block.eventId))
    return { skipped: `"${t}" already has a prep item` };
  return { plan: { f, day, title: t, ...prepDay(day, idx, todayIdx, mode) } };
}

/** The prep items, one insert per day. */
function addPreps(plans: Plan[], minutes: number) {
  for (const [day, ps] of groupBy(plans, (p) => p.target)) {
    const blocks = ps.map(
      (p): Block => ({
        ...newBlock('todo', esc(`Prep: ${p.title}`)),
        minutes,
        prepFor: p.f.block.eventId,
        ...(p.f.block.goalId ? { goalId: p.f.block.goalId } : {}),
      }),
    );
    useStore.getState().insertBlocks({ kind: 'day', day }, undefined, blocks, undefined, false);
  }
}

export const prepMeetingsTool: ToolSpec = {
  name: 'prep_meetings',
  description:
    "Give this week's meetings a prep to-do each: for every imported calendar event, a short \"Prep: …\" item on the day before (or the same day) with an estimate, linked to the meeting's goal if it has one. Meetings that already have prep or have already happened are skipped. Only this week is on the board; next week's meetings arrive with Monday's rollover and import, so ask again then. Without confirmed it only lists what it would add: read that back, ask, then call again with confirmed: true.",
  inputSchema: {
    type: 'object',
    properties: {
      meetings: {
        type: 'array',
        items: { type: 'string' },
        description: 'Which meetings, each by its text. Leave out for every meeting from today on.',
      },
      estimate: {
        type: 'string',
        description: 'How long each prep takes, such as 15m or 30m. Defaults to 15m.',
      },
      when: {
        type: 'string',
        enum: ['day before', 'same day'],
        description:
          "Where the prep goes. Defaults to the day before; a Monday meeting's prep stays on Monday, since the week starts there.",
      },
      confirmed: {
        type: 'boolean',
        description: 'true to add them. Leave it out to get the plan read back first.',
      },
    },
  },
  annotations: { consequentialHint: true, untrustedContentHint: true },
  execute: ({ meetings, estimate, when, confirmed }) => {
    const { data } = useStore.getState();
    const est = str(estimate).trim();
    const minutes = est ? parseMinutes(est) : 15;
    if (!minutes) throw toolError('estimate should be a length of time, such as 15m or 30m.');
    const mode = str(when).trim().toLowerCase() || 'day before';
    if (mode !== 'day before' && mode !== 'same day')
      throw toolError('when must be "day before" or "same day".');
    // After a weekend head start the board shows next week, so none of its days has passed yet.
    const todayIdx = weekBegun() ? WEEK_ORDER.indexOf(dayKeyForToday()) : -1;
    const everything = allItems();
    const all = everything.filter((f) => f.block.eventId && dayOf(f));
    if (all.length === 0)
      return 'There are no meetings on this week. Import them (the ⋯ menu on the week) or add them, then ask again.';
    const asked = Array.isArray(meetings)
      ? meetings.flatMap((m) => (str(m).trim() ? [str(m)] : []))
      : [];
    const chosen =
      asked.length > 0
        ? asked.map((q) => meetingByText(q, all, everything))
        : all.filter((f) => WEEK_ORDER.indexOf(dayOf(f)!) >= todayIdx);
    const prepped = new Set(everything.flatMap((f) => (f.block.prepFor ? [f.block.prepFor] : [])));
    const results = chosen.map((f) => planPrep(f, todayIdx, prepped, mode));
    const plans = results.flatMap((r) => (r.plan ? [r.plan] : []));
    const skipped = results.flatMap((r) => (r.skipped ? [r.skipped] : []));
    if (plans.length === 0)
      return `Nothing to add${skipped.length > 0 ? `: ${skipped.join('; ')}` : ''}.`;
    const capacity = (data.settings.dayHours ?? DEFAULT_DAY_HOURS) * 60;
    const room = (d: DayKey) =>
      d === 'weekend'
        ? 'no hours set'
        : roomLeft(capacity - totalMinutes(dayLoad(data.week.days[d])));
    const going = confirmed === true;
    const lines = [
      `${going ? 'Added' : 'Would add'} ${plans.length} prep item${plans.length === 1 ? '' : 's'}, ${formatMinutes(minutes)} each:`,
      ...plans.map(
        (p) =>
          `- "Prep: ${p.title}" on ${DAY_LABEL[p.target]} for ${DAY_LABEL[p.day]}'s ${plain(p.f.block.text)}${p.note} · ${DAY_LABEL[p.target]} ${room(p.target)}`,
      ),
      ...(skipped.length > 0 ? [`Skipped: ${skipped.join('; ')}.`] : []),
    ];
    if (!going) {
      return [
        ...lines,
        'Read this back and ask. Call again with confirmed: true to add them; undo_last takes them all back.',
      ].join('\n');
    }
    addPreps(plans, minutes);
    return lines.join('\n');
  },
};
