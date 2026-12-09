// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { formatMinutes, parseMinutes } from '../../capacity';
import { goalById } from '../../goals';
import { useStore } from '../../store';
import type { Routine, RoutineDay } from '../../types';
import { repeatLabel, routineDays } from '../../week';
import { parseRoutineDays } from '../days';
import { findRoutine, resolveGoal } from '../find';
import { str, toolError, type ToolSpec } from '../spec';
import { esc, plain, shortId } from '../words';

type RoutinePatch = Partial<Pick<Routine, 'text' | 'minutes' | 'goalId' | 'days'>>;

/** One part of a routine edit: the patch it applies, and its description for the reply. */
interface RoutineChange {
  patch: RoutinePatch;
  change: string;
}

function daysChange(r: Routine, chosen: RoutineDay[] | undefined): RoutineChange | undefined {
  if (!chosen) return undefined;
  return {
    patch: { days: chosen.length > 0 ? chosen : undefined },
    change: `it comes back ${repeatLabel({ ...r, repeat: chosen.length > 0 ? 'custom' : 'weekdays', days: chosen })}`,
  };
}

function estimateChange(est: string): RoutineChange | undefined {
  if (!est) return undefined;
  if (/^(none|clear|0)$/i.test(est))
    return { patch: { minutes: undefined }, change: 'the estimate is cleared' };
  const minutes = parseMinutes(est);
  if (!minutes)
    throw toolError('estimate should be a length of time, such as 20m or 1h, or none to clear it.');
  return { patch: { minutes }, change: `it takes ${formatMinutes(minutes)} each day` };
}

function goalChange(gq: string): RoutineChange | undefined {
  if (!gq) return undefined;
  if (/^(none|no goal|clear|off)$/i.test(gq))
    return { patch: { goalId: undefined }, change: 'it is off its goal' };
  const g = resolveGoal(gq);
  return { patch: { goalId: g.id }, change: `it is linked to "${g.label}"` };
}

export const getRoutinesTool: ToolSpec = {
  name: 'get_routines',
  description:
    "The routines: to-dos that come back on a schedule (every weekday, or chosen days), each with its estimate, its goal, and how many of this week's instances are done.",
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  execute: () => {
    const { data } = useStore.getState();
    if (data.routines.length === 0)
      return 'No routines yet. add_routine makes one, or edit_item with repeat: true turns a weekday to-do into one.';
    return data.routines
      .map((r) => {
        const goal = goalById(data, r.goalId);
        const instances = routineDays(r).flatMap((d) =>
          data.week.days[d].filter((b) => b.routineId === r.id),
        );
        const done = instances.filter((b) => b.done).length;
        return `↻ ${plain(r.text)}${r.minutes ? ` (${formatMinutes(r.minutes)})` : ''}${goal ? ` [goal: ${goal.label}]` : ''} · ${repeatLabel(r)} · this week ${done} of ${instances.length} done (id ${shortId(r.id)})`;
      })
      .join('\n');
  },
};

export const addRoutineTool: ToolSpec = {
  name: 'add_routine',
  description:
    "Make a to-do that comes back every weekday, or on the days given, with an instance on each of those days this week and of every week after. Give it an estimate so it counts toward each day's hours, and a goal to link it to, if any.",
  inputSchema: {
    type: 'object',
    properties: {
      text: { type: 'string', description: 'The routine, as the user phrased it.' },
      days: {
        type: 'array',
        items: { type: 'string' },
        description:
          'The days it comes back, such as ["mon", "wed", "fri"] or ["weekend"]. Leave out for every weekday.',
      },
      estimate: {
        type: 'string',
        description: 'How long it takes each day, such as 20m or 1h. Optional.',
      },
      goal: { type: 'string', description: 'The goal to link it to, by name. Optional.' },
    },
    required: ['text'],
  },
  execute: ({ text, days, estimate, goal }) => {
    const chosen = parseRoutineDays(days);
    const t = str(text).trim();
    if (!t) throw toolError('Give the routine some text.');
    const est = str(estimate).trim();
    const minutes = est ? parseMinutes(est) : undefined;
    if (est && !minutes)
      throw toolError('estimate should be a length of time, such as 20m, 1h, or 1h30.');
    const g = str(goal).trim() ? resolveGoal(str(goal)) : undefined;
    const { data } = useStore.getState();
    const dup = data.routines.find((r) => plain(r.text).toLowerCase() === t.toLowerCase());
    if (dup)
      throw toolError(
        `"${t}" already repeats ${repeatLabel(dup)}. edit_routine changes it; remove_routine stops it.`,
      );
    const id = useStore.getState().addRoutine(esc(t), {
      ...(chosen?.length ? { days: chosen } : {}),
      ...(minutes ? { minutes } : {}),
      ...(g ? { goalId: g.id } : {}),
    });
    const made = useStore.getState().data.routines.find((r) => r.id === id)!;
    return `"${t}" now repeats ${repeatLabel(made)}${minutes ? `, ${formatMinutes(minutes)} each` : ''}${g ? `, for the goal "${g.label}"` : ''}: it is on those days this week already and comes back every week (id ${shortId(id)}).`;
  },
};

export const editRoutineTool: ToolSpec = {
  name: 'edit_routine',
  description:
    'Change a routine and every instance of it this week: its text, its estimate ("none" clears it), its goal ("none" unlinks), or the days it comes back on.',
  inputSchema: {
    type: 'object',
    properties: {
      routine: { type: 'string', description: 'The routine, by text or id.' },
      text: { type: 'string', description: 'New text.' },
      days: {
        type: 'array',
        items: { type: 'string' },
        description:
          'The days it comes back from now on, such as ["mon", "wed", "fri"] or ["weekend"]; ["weekdays"] for Monday to Friday.',
      },
      estimate: { type: 'string', description: 'New estimate, such as 20m; "none" clears it.' },
      goal: { type: 'string', description: 'A goal by name, or "none".' },
    },
    required: ['routine'],
  },
  execute: ({ routine, days, text, estimate, goal }) => {
    const r = findRoutine(str(routine));
    const t = str(text).trim();
    // In this order, so the reply reads in the order the fields are listed.
    const parts = [
      daysChange(r, parseRoutineDays(days)),
      t ? { patch: { text: esc(t) }, change: `it is now "${t}"` } : undefined,
      estimateChange(str(estimate).trim()),
      goalChange(str(goal).trim()),
    ].filter((p): p is RoutineChange => p !== undefined);
    if (parts.length === 0)
      throw toolError('Give new text, days, an estimate, a goal, or a mix of them.');
    const patch = parts.reduce<RoutinePatch>((all, p) => ({ ...all, ...p.patch }), {});
    useStore.getState().updateRoutine(r.id, patch);
    return `Updated the routine "${plain(r.text)}": ${parts.map((p) => p.change).join('; ')}.`;
  },
};

export const removeRoutineTool: ToolSpec = {
  name: 'remove_routine',
  description:
    'Stop a routine. Its open instances this week are removed; any already done stay as ordinary to-dos.',
  inputSchema: {
    type: 'object',
    properties: { routine: { type: 'string', description: 'The routine, by text or id.' } },
    required: ['routine'],
  },
  annotations: { consequentialHint: true },
  execute: ({ routine }) => {
    const r = findRoutine(str(routine));
    useStore.getState().removeRoutine(r.id);
    return `"${plain(r.text)}" no longer repeats; this week's open copies are gone and the done ones stay.`;
  },
};
