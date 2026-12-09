// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import type { List } from '../../types';
import { parseISODate, toISODate } from '../../week';
import { planForward, planWorkback, prevWorkingDay, workingDaysBetween } from '../../workback';
import { boardCards, buildPlanPage, taskLines } from '../boards';
import { isIsoDate } from '../days';
import { findTask, pageByName } from '../find';
import { asToolError, str, toolError, type ToolSpec } from '../spec';

const q = (n: string) => `"${n}"`;

const ISO_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
/** A date as add_task takes it: written YYYY-MM-DD, and a date Date.parse can read. */
const isTaskDate = (v: string) => ISO_SHAPE.test(v) && !Number.isNaN(Date.parse(v));

/** A week after the start. Parse as a local date; a bare YYYY-MM-DD would be read as UTC and can slip a day. */
function weekAfter(start: string): string {
  const d = new Date(start + 'T00:00:00');
  d.setDate(d.getDate() + 7);
  return toISODate(d);
}

/** Finds the named Gantt page, or the only one. */
function ganttNamed(page: string): List {
  const gantts = useStore.getState().data.lists.filter((l) => l.kind === 'gantt');
  const p = page.trim().toLowerCase();
  const only = gantts.length === 1 ? gantts[0] : undefined;
  const list = p
    ? (gantts.find((l) => l.name.toLowerCase() === p) ??
      gantts.find((l) => l.name.toLowerCase().includes(p)))
    : only;
  if (!list)
    throw toolError(
      gantts.length > 0
        ? `Which timeline? ${gantts.map((l) => l.name).join(', ')}.`
        : 'There is no Gantt page yet. Create one from New page first.',
    );
  return list;
}

/** Runs a plan of the board's cards. A dependency loop becomes a tool error that says what to change. */
const runPlan = <T>(plan: () => T): T =>
  asToolError(plan, ' Change a "Depends on" with set_card_field, then try again.');

const defaultedLines = (names: string[]) =>
  names.length > 0
    ? [`No estimate on ${names.map(q).join(', ')}: given 1 day each. Set one with set_card_field.`]
    : [];

function workbackNotes(plan: ReturnType<typeof planWorkback>): string[] {
  const one = plan.unlinked.length === 1;
  return [
    ...(plan.late.length > 0
      ? [
          `Warning: "${plan.late[0].name}" would have to start ${plan.late[0].start}, which has passed${plan.late.length > 1 ? ` (${plan.late.length} tasks start in the past)` : ''}. Move the due date out or cut estimates.`,
        ]
      : []),
    ...defaultedLines(plan.defaulted),
    ...(plan.unlinked.length > 0
      ? [
          `Not linked to anything: ${plan.unlinked.map(q).join(', ')}. ${one ? 'It ends' : 'They run side by side and end'} on the due date; add a "Depends on" to sequence ${one ? 'it' : 'them'}.`,
        ]
      : []),
  ];
}

/** Lists the cards a forward plan starts with, and the unlinked cards that run alongside. */
function startLines(plan: ReturnType<typeof planForward>, n: number): string[] {
  if (plan.unlinked.length === n && n > 1) {
    return [
      `No card depends on another, so all ${n} start on ${plan.start} side by side and the plan is only as long as the longest estimate. Add a "Depends on" with set_card_field to sequence them.`,
    ];
  }
  const one = plan.unlinked.length === 1;
  return [
    `Start with ${plan.first.map(q).join(', ')}: ${plan.first.length === 1 ? 'it waits for nothing' : 'they wait for nothing, so they run side by side'}.`,
    ...(plan.unlinked.length > 0
      ? [
          `Not linked to anything: ${plan.unlinked.map(q).join(', ')}. ${one ? 'It starts' : 'They start'} on the first day beside the rest; add a "Depends on" to sequence ${one ? 'it' : 'them'}.`,
        ]
      : []),
  ];
}

/** Compares a forward plan's finish day with a due date. */
function dueLine(due: string, finish: string): string {
  const dueDay = toISODate(prevWorkingDay(parseISODate(due)));
  const dueText =
    dueDay === due ? `the due date ${due}` : `${dueDay}, the last working day before ${due}`;
  const over = workingDaysBetween(dueDay, finish);
  const days = (k: number) => `${k} working day${k === 1 ? '' : 's'}`;
  if (over > 0)
    return `That runs ${days(over)} past ${dueText}. Cut estimates, drop a "Depends on" so more runs side by side, or start earlier.`;
  if (over === 0) return `That finishes exactly on ${dueText}.`;
  return `That fits, with ${days(-over)} to spare before ${dueText}.`;
}

export const addTaskTool: ToolSpec = {
  name: 'add_task',
  description:
    'Add a task with a start and end date to a Gantt timeline page. Dates are written as YYYY-MM-DD; the end date is inclusive.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'What the task is.' },
      start: { type: 'string', description: 'First day, as YYYY-MM-DD.' },
      end: {
        type: 'string',
        description: 'Last day, as YYYY-MM-DD. Defaults to a week after start.',
      },
      page: { type: 'string', description: 'The Gantt page. Optional when there is only one.' },
    },
    required: ['name', 'start'],
  },
  execute: ({ name, start, end, page }) => {
    const n = str(name).trim();
    if (!n) throw toolError('Give the task a name.');
    const s = str(start).trim();
    if (!isTaskDate(s)) throw toolError('start must be a date written as YYYY-MM-DD.');
    const given = str(end).trim();
    if (given && !isTaskDate(given)) throw toolError('end must be a date written as YYYY-MM-DD.');
    const e = given || weekAfter(s);
    if (e < s) throw toolError('end must not be before start.');
    const list = ganttNamed(str(page));
    useStore.getState().addTask(list.id);
    const created = useStore
      .getState()
      .data.lists.find((l) => l.id === list.id)
      ?.tasks?.at(-1);
    if (!created) throw toolError('The task could not be created.');
    useStore.getState().updateTask(list.id, created.id, { name: n, start: s, end: e });
    return `Added task "${n}" to ${list.name}, ${s} → ${e}.`;
  },
};

export const editTaskTool: ToolSpec = {
  name: 'edit_task',
  description:
    'Rename or reschedule a task on a Gantt timeline page. Dates are written as YYYY-MM-DD.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', description: 'The task, by name or id from get_items.' },
      page: { type: 'string', description: 'The Gantt page. Optional when there is only one.' },
      name: { type: 'string', description: 'New name.' },
      start: { type: 'string', description: 'New first day, YYYY-MM-DD.' },
      end: { type: 'string', description: 'New last day, YYYY-MM-DD.' },
    },
    required: ['task'],
  },
  execute: ({ task, page, name, start, end }) => {
    const { list, task: t } = findTask(str(task), str(page) || undefined);
    const n = str(name).trim();
    const s0 = str(start).trim();
    const e0 = str(end).trim();
    if (s0 && !isIsoDate(s0)) throw toolError('start must be a date written as YYYY-MM-DD.');
    if (e0 && !isIsoDate(e0)) throw toolError('end must be a date written as YYYY-MM-DD.');
    const patch: { name?: string; start?: string; end?: string } = {
      ...(n ? { name: n } : {}),
      ...(s0 ? { start: s0 } : {}),
      ...(e0 ? { end: e0 } : {}),
    };
    if (Object.keys(patch).length === 0) throw toolError('Give a new name, start, or end.');
    if ((patch.end ?? t.end) < (patch.start ?? t.start))
      throw toolError('end must not be before start.');
    useStore.getState().updateTask(list.id, t.id, patch);
    return `Updated "${t.name}" on ${list.name}: ${patch.name ?? t.name}, ${patch.start ?? t.start} → ${patch.end ?? t.end}.`;
  },
};

export const deleteTaskTool: ToolSpec = {
  name: 'delete_task',
  description: 'Remove a task from a Gantt timeline page for good.',
  inputSchema: {
    type: 'object',
    properties: {
      task: { type: 'string', description: 'The task, by name or id.' },
      page: { type: 'string', description: 'The Gantt page. Optional when there is only one.' },
    },
    required: ['task'],
  },
  annotations: { consequentialHint: true },
  execute: ({ task, page }) => {
    const { list, task: t } = findTask(str(task), str(page) || undefined);
    useStore.getState().deleteTask(list.id, t.id);
    return `Deleted task "${t.name}" from ${list.name}.`;
  },
};

export const createWorkbackTool: ToolSpec = {
  name: 'create_workback',
  description:
    'Plan a board backwards from a due date onto a Gantt page: each card becomes a task sized by its Estimate (working days, 1 when unset) and placed so whatever it depends on finishes first, with the final tasks ending on the due date. Cards in a Done column are left out. Running it again for the same board rebuilds that page. To plan from a start date instead, use plan_forward.',
  inputSchema: {
    type: 'object',
    properties: {
      board: { type: 'string', description: 'The board page. Optional when there is only one.' },
      due: {
        type: 'string',
        description: 'The date everything must be finished by, as YYYY-MM-DD.',
      },
      name: {
        type: 'string',
        description: 'Name for the Gantt page. Defaults to "<board> workback".',
      },
    },
    required: ['due'],
  },
  execute: ({ board, due, name }) => {
    const list = pageByName(str(board), 'board');
    const d = str(due).trim();
    if (!isIsoDate(d)) throw toolError('due must be a date written as YYYY-MM-DD.');
    const { cards, skipped } = boardCards(list);
    const plan = runPlan(() => planWorkback(cards, d));
    const page = buildPlanPage(list, plan.tasks, str(name).trim(), `${list.name} workback`, {
      boardId: list.id,
      due: d,
    });
    return [
      `${page.existing ? 'Rebuilt' : 'Created'} "${page.name}": ${page.built.length} tasks working back from ${plan.due}${plan.due !== d ? ` (${d} is a weekend)` : ''} on working days${skipped ? `; ${skipped} done card${skipped === 1 ? '' : 's'} left out` : ''}.`,
      ...workbackNotes(plan),
      ...taskLines(cards, plan.tasks),
    ].join('\n');
  },
};

export const planForwardTool: ToolSpec = {
  name: 'plan_forward',
  description:
    'Plan a board forwards from a start date (today unless given) onto a Gantt page: each card becomes a task sized by its Estimate (working days, 1 when unset); cards that wait for nothing start on the first day, and every other card starts the working day after the last card it depends on ends. The reply names what to start with and the finish day, and says whether a due date fits. Done-column cards are left out; running it again rebuilds the page. To plan back from a due date, use create_workback.',
  inputSchema: {
    type: 'object',
    properties: {
      board: { type: 'string', description: 'The board page. Optional when there is only one.' },
      start: {
        type: 'string',
        description:
          'The day to start, as YYYY-MM-DD. Defaults to today; a weekend slides to the Monday after.',
      },
      due: {
        type: 'string',
        description:
          'Optional: a date everything should be finished by, as YYYY-MM-DD, to check the plan against.',
      },
      name: { type: 'string', description: 'Name for the Gantt page. Defaults to "<board> plan".' },
    },
  },
  execute: ({ board, start, due, name }) => {
    const list = pageByName(str(board), 'board');
    const s = str(start).trim();
    if (s && !isIsoDate(s)) throw toolError('start must be a date written as YYYY-MM-DD.');
    const d = str(due).trim();
    if (d && !isIsoDate(d)) throw toolError('due must be a date written as YYYY-MM-DD.');
    const from = s || toISODate(new Date());
    const { cards, skipped } = boardCards(list);
    const plan = runPlan(() => planForward(cards, from));
    const page = buildPlanPage(list, plan.tasks, str(name).trim(), `${list.name} plan`, {
      boardId: list.id,
      start: plan.start,
    });
    const n = page.built.length;
    return [
      `${page.existing ? 'Rebuilt' : 'Created'} "${page.name}": ${n} task${n === 1 ? '' : 's'} planned forward from ${plan.start}${plan.start !== from ? ` (${from} is a weekend)` : ''} on working days, finishing ${plan.finish}${skipped ? `; ${skipped} done card${skipped === 1 ? '' : 's'} left out` : ''}.`,
      ...startLines(plan, n),
      ...(d ? [dueLine(d, plan.finish)] : []),
      ...defaultedLines(plan.defaulted),
      ...taskLines(cards, plan.tasks),
    ].join('\n');
  },
};
