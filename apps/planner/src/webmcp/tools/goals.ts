// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import {
  dayLoad,
  DEFAULT_DAY_HOURS,
  formatMinutes,
  parseMinutes,
  totalMinutes,
} from '../../capacity';
import {
  describeBalance,
  goalBalance,
  goals as goalsOf,
  goalsPages,
  goalStats,
  readout,
  weekAlignment,
  weekLinks,
  type Goal,
} from '../../goals';
import { useStore, type Loc } from '../../store';
import type { Block, DayKey, Week } from '../../types';
import { formatWeekShort } from '../../week';
import { DAY_LABEL, DAY_SHORT, roomLeft } from '../days';
import { describeUnderGoal } from '../describe';
import { archivedWeek, resolveGoal } from '../find';
import { findItem, resolvePlace, type Place } from '../places';
import { str, toolError, type Args, type ToolSpec } from '../spec';
import { esc, plain, shortId } from '../words';

/** An agreed action, validated and with its location, ready to add. */
interface Ready {
  text: string;
  extra: { goalId: string; minutes?: number };
  loc: Loc;
  parentId: string | undefined;
  note: string;
}

const WEEKDAYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** Lists a goal's items from the six most recent past weeks that have any. */
function pastLines(archive: Week[], goalId: string): string[] {
  const past = archive
    .flatMap((w) => {
      const links = weekLinks(w, goalId);
      return links.length > 0 ? [{ w, links }] : [];
    })
    .slice(0, 6);
  if (past.length === 0) return ['No past week has anything for this goal yet.'];
  return [
    'Past weeks:',
    ...past.map(
      ({ w, links }) =>
        `  Week of ${formatWeekShort(w.start)}: ${links.map((l) => describeUnderGoal(l.block)).join('; ')}`,
    ),
  ];
}

export const getGoalsTool: ToolSpec = {
  name: 'get_goals',
  description:
    'Read the goals: each goal from every page marked "Use for goals" (with its page when there is more than one), how much of this week is on it (hours, open and done items), the items on the week with their day and id, the goal\'s own items still waiting on the goals page, and how much of the week is on any goal at all. Nothing moves onto the week on its own; use move_item or add_items for that. Goals are optional; a week with none on them is fine.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  execute: () => {
    const { data } = useStore.getState();
    const all = goalsOf(data);
    if (all.length === 0) {
      return goalsPages(data).length > 0
        ? 'The goals page has no Goal blocks yet. Add one with add_items (type goal) or by typing / then Goal on the page.'
        : 'No goals page yet. Open a page and press "Use for goals" in its header; its Goal blocks become the goals.';
    }
    const pages = goalsPages(data);
    const pageName = (g: Goal) =>
      pages.length > 1 ? ` · on ${pages.find((p) => p.id === g.pageId)?.name ?? 'a page'}` : '';
    const lines = all.map((g) => {
      const links = weekLinks(data.week, g.id);
      const items = links.map(
        (l) => `    ${DAY_LABEL[l.day]}: ${describeUnderGoal(l.block)} (id ${shortId(l.block.id)})`,
      );
      const waiting = (g.block.children ?? []).map(
        (b) => `    waiting: ${describeUnderGoal(b)} (id ${shortId(b.id)})`,
      );
      return `◎ ${g.name} (id ${shortId(g.id)})${pageName(g)}\n  ${readout(goalStats(data.week, data.archive, g.id))}${items.length > 0 ? '\n' + items.join('\n') : ''}${waiting.length > 0 ? '\n' + waiting.join('\n') : ''}`;
    });
    const a = weekAlignment(data.week);
    return `${lines.join('\n')}\n\nThis week: ${a.linked} of ${a.total} to-dos are on a goal.`;
  },
};

export const setGoalTool: ToolSpec = {
  name: 'set_goal',
  description:
    'Link an item to a goal, or unlink it from its goal. Find the item by text or id, naming the day or page if needed.',
  inputSchema: {
    type: 'object',
    properties: {
      item: { type: 'string', description: 'The item, by text or id.' },
      where: { type: 'string', description: 'Day or page to look in. Optional.' },
      goal: { type: 'string', description: 'The goal by name, or "none" to unlink.' },
    },
    required: ['item', 'goal'],
  },
  execute: ({ item, where, goal }) => {
    const f = findItem(str(item), str(where) || undefined);
    if (f.block.type === 'goal')
      throw toolError('That item is a goal; a goal cannot be linked to another goal.');
    const g = str(goal).trim();
    if (/^(none|no goal|clear|off)$/i.test(g)) {
      useStore.getState().updateBlock(f.ref.loc, f.ref.id, { goalId: undefined }, f.ref.parentId);
      return `"${plain(f.block.text)}" on ${f.where} is no longer on a goal.`;
    }
    const target = resolveGoal(g);
    useStore.getState().updateBlock(f.ref.loc, f.ref.id, { goalId: target.id }, f.ref.parentId);
    return `"${plain(f.block.text)}" on ${f.where} is now linked to "${target.label}".`;
  },
};

export const goalBalanceTool: ToolSpec = {
  name: 'goal_balance',
  description:
    'Where a week\'s finished work went, goal by goal: the share of estimated time behind done to-dos for each goal, what was finished without a goal, what is still open per goal, and which goals have nothing planned on the week at all (with when each was last touched). Answers "which goals got nothing this week?" and "where did my time go?". Notes doesn\'t count as planned.',
  inputSchema: {
    type: 'object',
    properties: {
      week: {
        type: 'string',
        description: '"this" (default), "last", or a date inside a past week as YYYY-MM-DD.',
      },
    },
  },
  annotations: { readOnlyHint: true },
  execute: ({ week }) => {
    const { data } = useStore.getState();
    const goalList = goalsOf(data);
    if (goalList.length === 0) {
      return goalsPages(data).length > 0
        ? 'The goals page has no Goal blocks yet, so there is nothing to balance.'
        : 'No goals page yet. Open a page and press "Use for goals" in its header; its Goal blocks become the goals.';
    }
    const q = str(week).trim().toLowerCase();
    let w: Week;
    let earlier: Week[];
    let when: string;
    if (!q || q === 'this' || q === 'this week' || q === 'current') {
      w = data.week;
      earlier = data.archive;
      when = 'this week';
    } else {
      w = q === 'last' || q === 'last week' ? archivedWeek('') : archivedWeek(q);
      const at = data.archive.findIndex((x) => x.id === w.id);
      earlier = data.archive.slice(at + 1);
      when = `the week of ${formatWeekShort(w.start)}`;
    }
    const b = goalBalance(goalList, w, earlier);
    const rows = b.goals.map((s) => {
      if (s.unplanned)
        return `◎ ${s.goal.label} — nothing planned${s.lastTouched ? ` · last touched ${formatWeekShort(s.lastTouched)}` : ' · never touched'}`;
      const share =
        b.totalDoneMinutes && s.doneMinutes
          ? ` · ${Math.round((s.doneMinutes / b.totalDoneMinutes) * 100)}% of finished time`
          : '';
      return `◎ ${s.goal.label} — finished ${formatMinutes(s.doneMinutes)} (${s.doneCount} done)${share} · open ${formatMinutes(s.openMinutes)} (${s.openCount})`;
    });
    return `${describeBalance(b, when)}\n\n${rows.join('\n')}${b.unlinkedDoneCount ? `\nNot on a goal — finished ${formatMinutes(b.unlinkedDoneMinutes)} (${b.unlinkedDoneCount} done)` : ''}`;
  },
};

export const goalContextTool: ToolSpec = {
  name: 'goal_context',
  description:
    'Everything an agent needs to propose next steps for one goal: what is on the week for it (done and open, with estimates), what is waiting under it on the goals page, what past weeks did for it, and how many free hours each weekday still has. Read this, then propose a few concrete next actions with a day and an estimate each, show them to the user, and add them with plan_goal only after they agree.',
  inputSchema: {
    type: 'object',
    properties: { goal: { type: 'string', description: 'The goal, by name.' } },
    required: ['goal'],
  },
  annotations: { readOnlyHint: true, untrustedContentHint: true },
  execute: ({ goal }) => {
    const g = resolveGoal(str(goal));
    const { data } = useStore.getState();
    const item = (b: Block) => `${describeUnderGoal(b)} (id ${shortId(b.id)})`;
    const waiting = g.block.children ?? [];
    const capacity = (data.settings.dayHours ?? DEFAULT_DAY_HOURS) * 60;
    const room = WEEKDAYS.map(
      (d) => `${DAY_SHORT[d]} ${roomLeft(capacity - totalMinutes(dayLoad(data.week.days[d])))}`,
    );
    return [
      `◎ ${g.label} (id ${shortId(g.id)})`,
      `This week: ${readout(goalStats(data.week, data.archive, g.id))}`,
      ...weekLinks(data.week, g.id).map((l) => `  ${DAY_LABEL[l.day]}: ${item(l.block)}`),
      waiting.length > 0
        ? `Waiting under the goal (not on a day yet):`
        : 'Nothing is waiting under the goal.',
      ...waiting.map((b) => `  ${item(b)}`),
      ...pastLines(data.archive, g.id),
      `Room this week (of ${formatMinutes(capacity)} a day): ${room.join(', ')}.`,
      'Next: propose 3–5 concrete next actions for this goal, each with a day that has room (or "under the goal" to leave it waiting) and an estimate. Show them to the user as a list and ask. Only when they say yes, call plan_goal with exactly those items and confirmed: true.',
    ].join('\n');
  },
};

export const planGoalTool: ToolSpec = {
  name: 'plan_goal',
  description:
    'Add an agreed set of next actions for a goal, each linked to it: on a day of this week, or under the goal on the goals page to wait there. Call this only after the user has seen the exact items (text, day, estimate) and agreed; the call is refused otherwise.',
  inputSchema: {
    type: 'object',
    properties: {
      goal: { type: 'string', description: 'The goal, by name.' },
      items: {
        type: 'array',
        description: 'The actions the user agreed to, in order. At most 8.',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'The action, as agreed.' },
            where: {
              type: 'string',
              description:
                'A day (Monday…Friday, Weekend, today, tomorrow), or "goal" to leave it waiting under the goal. Defaults to "goal".',
            },
            estimate: {
              type: 'string',
              description: 'How long it will take, such as 30m, 2h, or 1h30. Optional.',
            },
          },
          required: ['text'],
        },
      },
      confirmed: {
        type: 'boolean',
        description:
          'true only after the user has seen this exact list and said yes. Never set it on your own.',
      },
    },
    required: ['goal', 'items', 'confirmed'],
  },
  annotations: { consequentialHint: true },
  execute: ({ goal, items, confirmed }) => {
    if (confirmed !== true) {
      throw toolError(
        'Not added. Show the user the exact items first (text, day, estimate), ask, and call again with confirmed: true once they agree.',
      );
    }
    const g = resolveGoal(str(goal));
    const list = Array.isArray(items) ? (items as Args[]) : [];
    if (list.length === 0) throw toolError('Give at least one item: { text, where?, estimate? }.');
    if (list.length > 8)
      throw toolError(
        'At most 8 items in one plan; agree on the first 8 and add the rest separately.',
      );
    // Every item is validated before any is added, so either all are added or none are.
    const ready = list.map((it, i): Ready => {
      const text = str(it.text).trim();
      const fail = (why: string) =>
        toolError(`Item ${i + 1}${text ? ` ("${text}")` : ''}: ${why} Nothing was added.`);
      if (!text) throw fail('every item needs text.');
      const w = str(it.where).trim().toLowerCase();
      const est = str(it.estimate).trim();
      const minutes = est ? parseMinutes(est) : undefined;
      if (est && !minutes) throw fail(`"${est}" is not a length of time; use 30m, 2h, or 1h30.`);
      const extra = { goalId: g.id, ...(minutes ? { minutes } : {}) };
      const took = minutes ? ` (${formatMinutes(minutes)})` : '';
      if (!w || w === 'goal' || w === 'under the goal' || w === 'waiting') {
        return {
          text,
          extra,
          loc: { kind: 'list', listId: g.pageId },
          parentId: g.id,
          note: `"${text}" under the goal${took}`,
        };
      }
      let place: Place;
      try {
        place = resolvePlace(w);
      } catch {
        throw fail(
          `"${str(it.where)}" is not a day of this week. Use Monday…Friday, Weekend, today, tomorrow, or "goal".`,
        );
      }
      if (place.loc?.kind !== 'day')
        throw fail(
          `"${str(it.where)}" is not a day of this week. Use Monday…Friday, Weekend, today, tomorrow, or "goal".`,
        );
      return {
        text,
        extra,
        loc: place.loc,
        parentId: undefined,
        note: `"${text}" on ${place.label}${took}`,
      };
    });
    for (const r of ready)
      useStore.getState().addBlock(r.loc, esc(r.text), 'todo', r.parentId, r.extra);
    return `Added for "${g.label}": ${ready.map((r) => r.note).join('; ')}.`;
  },
};
