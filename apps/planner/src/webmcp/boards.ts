// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { nextHue, useStore } from '../store';
import type { Block, BoardColumn, CardFieldDef, GanttTask, List } from '../types';
import { formatEstimate, parseEstimate, type PlannedTask, type WorkbackCard } from '../workback';
import { toolError } from './spec';
import { plain } from './words';

const cardById = (list: List, id: string): Block | undefined =>
  (list.columns ?? []).flatMap((c) => c.blocks).find((b) => b.id === id);

/** One field of a card, as a listing shows it; nothing for fields a listing leaves out. */
function fieldMeta(list: List, def: CardFieldDef, v: string): string[] {
  if (def.type === 'estimate') {
    const days = parseEstimate(v);
    return days == null ? [] : [formatEstimate(days)];
  }
  if (def.type !== 'depends') return [];
  const names = v.split(',').flatMap((id) => {
    const card = cardById(list, id);
    return card ? [`"${plain(card.text)}"`] : [];
  });
  return names.length > 0 ? [`after ${names.join(', ')}`] : [];
}

/** A card's estimate and what it waits for, for listings: ` · 3d · after "Sketch the idea"`. */
export function cardMeta(list: List, b: Block): string {
  const parts = (list.cardFields ?? []).flatMap((def) => {
    const v = b.fields?.[def.id];
    return v ? fieldMeta(list, def, v) : [];
  });
  return parts.length > 0 ? ` · ${parts.join(' · ')}` : '';
}

const isDoneColumn = (c: BoardColumn) => /^done$/i.test(c.name.trim());
const isCheckedOff = (b: Block) => b.type === 'todo' && b.done === true;

/** A board's cards as planner input: every column but Done, leaving out checked-off to-dos and dividers. */
export function boardCards(list: List): { cards: WorkbackCard[]; skipped: number } {
  const estimateDef = (list.cardFields ?? []).find((c) => c.type === 'estimate');
  const dependsDef = (list.cardFields ?? []).find((c) => c.type === 'depends');
  const columns = list.columns ?? [];
  const open = columns.filter((c) => !isDoneColumn(c)).flatMap((c) => c.blocks);
  const skipped =
    columns.filter(isDoneColumn).reduce((n, c) => n + c.blocks.length, 0) +
    open.filter(isCheckedOff).length;
  const cards = open.flatMap((b): WorkbackCard[] => {
    if (b.type === 'rule' || isCheckedOff(b)) return [];
    const est = estimateDef ? parseEstimate(b.fields?.[estimateDef.id] ?? '') : undefined;
    return [
      {
        id: b.id,
        name: plain(b.text) || 'Untitled card',
        estimate: est ?? undefined,
        dependsOn: dependsDef ? (b.fields?.[dependsDef.id] ?? '').split(',').filter(Boolean) : [],
      },
    ];
  });
  if (cards.length === 0)
    throw toolError(
      `"${list.name}" has no cards to schedule${skipped ? ' outside Done' : ''}. Add some with add_items first.`,
    );
  return { cards, skipped };
}

/** The plan's tasks as the Gantt page keeps them: each keeps its id and colour from the last run, matched by its card. */
function ganttTasks(tasks: PlannedTask[], prev: GanttTask[]): GanttTask[] {
  const old = (t: PlannedTask) => prev.find((p) => p.cardId === t.cardId);
  const ids = tasks.map((t) => old(t)?.id ?? crypto.randomUUID());
  const idFor = new Map(tasks.map((t, i) => [t.cardId, ids[i]]));
  return tasks.reduce<GanttTask[]>((built, t, i) => {
    const deps = t.dependsOn.flatMap((c) => {
      const id = idFor.get(c);
      return id ? [id] : [];
    });
    const task: GanttTask = {
      id: ids[i],
      name: t.name,
      start: t.start,
      end: t.end,
      cardId: t.cardId,
      hue: old(t)?.hue ?? nextHue(built),
      ...(deps.length > 0 ? { dependsOn: deps } : {}),
    };
    return [...built, task];
  }, []);
}

/**
 * Put a plan's tasks on the Gantt page built from this board, making the page when there is none:
 * the one named, else the board's page planned the same way (a workback and a forward plan of one
 * board are two pages). Tasks keep their id and colour across re-runs, matched by their card.
 */
export function buildPlanPage(
  board: List,
  tasks: PlannedTask[],
  wanted: string,
  defaultName: string,
  from: NonNullable<List['workback']>,
): { name: string; id: string; existing: boolean; built: GanttTask[] } {
  const store = useStore.getState();
  const gantts = store.data.lists.filter((l) => l.kind === 'gantt');
  const sameWay = (l: List) =>
    l.workback?.boardId === board.id && !!l.workback.start === !!from.start;
  const existing = wanted
    ? gantts.find((l) => l.name.toLowerCase() === wanted.toLowerCase())
    : gantts.find(sameWay);
  if (existing && existing.workback?.boardId !== board.id && (existing.tasks ?? []).length > 0) {
    throw toolError(
      `"${existing.name}" is a Gantt page with ${existing.tasks?.length ?? 0} tasks that were not built from ${board.name}. Give the plan another name.`,
    );
  }
  const name = existing?.name ?? (wanted || defaultName);
  const id = existing?.id ?? store.addList(name, 'gantt');
  const built = ganttTasks(tasks, existing?.tasks ?? []);
  store.setTasks(id, built, from);
  store.setView({ name: 'list', listId: id });
  return { name, id, existing: !!existing, built };
}

/** One line per task in plan order, naming what each one waits for. */
export function taskLines(cards: WorkbackCard[], tasks: PlannedTask[]): string[] {
  const names = new Map(cards.map((c) => [c.id, c.name]));
  const q = (n: string) => `"${n}"`;
  return tasks.map(
    (t) =>
      `- ${t.name}: ${t.start} → ${t.end}, ${t.days}d${t.dependsOn.length > 0 ? ` after ${t.dependsOn.map((id) => q(names.get(id) ?? '?')).join(', ')}` : ''}`,
  );
}
