// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { goals as goalsOf, type Goal } from '../goals';
import { useStore } from '../store';
import type { Block, GanttTask, List, Routine, Week } from '../types';
import { parseISODate } from '../week';
import { isIsoDate } from './days';
import { firstHits, toolError } from './spec';
import { plain, shortId } from './words';

/** Finds a page by name, optionally of one kind. If none matches, the error lists the pages. */
export function pageByName(name: string, kind?: List['kind']): List {
  const q = name.trim().toLowerCase();
  const { data } = useStore.getState();
  const pool = kind ? data.lists.filter((l) => (l.kind ?? 'doc') === kind) : data.lists;
  const none = `There is no ${kind ?? ''} page yet. Use create_page first.`;
  if (!q) {
    if (pool.length === 1) return pool[0];
    throw toolError(pool.length > 0 ? `Which page? ${pool.map((l) => l.name).join(', ')}.` : none);
  }
  const list =
    pool.find((l) => l.name.toLowerCase() === q) ??
    pool.find((l) => l.name.toLowerCase().includes(q));
  if (!list)
    throw toolError(
      pool.length > 0
        ? `No ${kind ?? ''} page called "${name}". Pages: ${pool.map((l) => l.name).join(', ')}.`
        : none,
    );
  return list;
}

export function findTask(query: string, page?: string): { list: List; task: GanttTask } {
  const list = pageByName(page ?? '', 'gantt');
  const q = query.trim().toLowerCase();
  if (!q) throw toolError('Say which task, by its name or the id from get_items.');
  const tasks = list.tasks ?? [];
  const hits = firstHits(
    () => tasks.filter((t) => t.id.startsWith(q)),
    () => tasks.filter((t) => t.name.toLowerCase() === q),
    () => tasks.filter((t) => t.name.toLowerCase().includes(q)),
  );
  if (hits.length === 1) return { list, task: hits[0] };
  if (hits.length > 1)
    throw toolError(
      `"${query}" matches ${hits.length} tasks: ${hits.map((t) => `"${t.name}" (id ${shortId(t.id)})`).join(', ')}. Use the id.`,
    );
  throw toolError(
    `No task matching "${query}" on ${list.name}. Tasks: ${tasks.map((t) => `"${t.name}"`).join(', ') || '(none)'}.`,
  );
}

/** Finds a routine by its text or id prefix. If none matches, the error lists the routines. */
export function findRoutine(query: string): Routine {
  const q = query.trim().toLowerCase();
  const { routines } = useStore.getState().data;
  const names = (rs: Routine[]) => rs.map((r) => `"${plain(r.text)}"`).join(', ');
  if (!q)
    throw toolError(
      routines.length > 0 ? `Say which routine: ${names(routines)}.` : 'There are no routines yet.',
    );
  const hits = firstHits(
    () => routines.filter((r) => r.id.startsWith(q)),
    () => routines.filter((r) => plain(r.text).toLowerCase() === q),
    () => routines.filter((r) => plain(r.text).toLowerCase().includes(q)),
  );
  if (hits.length === 1) return hits[0];
  if (hits.length > 1)
    throw toolError(
      `"${query}" matches ${hits.length} routines: ${names(hits)}. Use more of the text.`,
    );
  throw toolError(`No routine matching "${query}". Routines: ${names(routines) || '(none)'}.`);
}

/** Finds a goal named with its page: "Launch on Q4 plan", "Launch · Q4 plan" or "Launch (Q4 plan)". */
function goalOnPage(all: Goal[], q: string): Goal | undefined {
  const qualified = /^(.+?)\s*(?:\((.+)\)|·\s*(.+)|\bon\s+(.+))$/.exec(q);
  if (!qualified) return undefined;
  const goalName = qualified[1].trim();
  const pageName = (qualified[2] ?? qualified[3] ?? qualified[4]).trim();
  const hits = all.filter(
    (g) => g.name.toLowerCase() === goalName && g.page.toLowerCase().includes(pageName),
  );
  return hits.length === 1 ? hits[0] : undefined;
}

/** Finds a goal by name. If none matches, the error lists the goals, or says how to add one if none exist. */
export function resolveGoal(name: string): Goal {
  const q = name.trim().toLowerCase();
  const all = goalsOf(useStore.getState().data);
  if (all.length === 0) {
    throw toolError(
      'There are no goals yet. Open a page, press "Use for goals" in its header, and add Goal blocks to it (type / then Goal).',
    );
  }
  const labels = (gs: Goal[]) => gs.map((g) => `"${g.label}"`).join(', ');
  if (!q) throw toolError(`Say which goal: ${labels(all)}.`);
  const one = (hits: Goal[]) => (hits.length === 1 ? hits[0] : undefined);
  const exact =
    one(all.filter((g) => g.name.toLowerCase() === q)) ??
    one(all.filter((g) => g.label.toLowerCase() === q));
  if (exact) return exact;
  const onPage = goalOnPage(all, q);
  if (onPage) return onPage;
  const hits = all.filter((g) => g.label.toLowerCase().includes(q));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    const shared = hits.some((g) => g.label !== g.name);
    throw toolError(
      `"${name}" matches ${hits.length} goals: ${labels(hits)}. ${shared ? `Name the page too, like "${hits[0].name} on ${hits[0].page}".` : 'Use more of the name.'}`,
    );
  }
  throw toolError(`No goal matching "${name}". Goals: ${labels(all)}.`);
}

/** Finds an archived week by any date inside it, or the most recent one when `when` is empty. */
export function archivedWeek(when: string): Week {
  const { archive } = useStore.getState().data;
  if (archive.length === 0)
    throw toolError(
      'There is no past week yet: the first review opens once a week has been archived.',
    );
  const q = when.trim().toLowerCase();
  if (!q || q === 'last week') return archive[0];
  if (!isIsoDate(q))
    throw toolError(
      'Say which week as a date inside it, written YYYY-MM-DD, or leave it out for last week.',
    );
  const t = parseISODate(q).getTime();
  const hit = archive.find((w) => {
    const start = parseISODate(w.start).getTime();
    return t >= start && t < start + 7 * 86_400_000;
  });
  if (!hit) {
    throw toolError(
      `No archived week holds ${q}. Past weeks start on ${archive
        .slice(0, 6)
        .map((w) => w.start)
        .join(', ')}${archive.length > 6 ? ', …' : ''}.`,
    );
  }
  return hit;
}

/** Open to-dos at any depth. */
const openTodos = (blocks: Block[]): Block[] =>
  blocks.flatMap((b) => [
    ...(b.type === 'todo' && !b.done ? [b] : []),
    ...(b.children?.length ? openTodos(b.children) : []),
  ]);

/** Returns the open to-dos in Notes at any depth, which the Monday review asks about. */
export const notesToTriage = (): Block[] => openTodos(useStore.getState().data.week.days.notes);
