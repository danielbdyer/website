// Finding and replacing blocks anywhere in the planner document, for the agent API (EPIC.md
// Milestone 5). The document holds many block lists: one per day of the current and archived weeks,
// and per page, journal entry, board column and scheduled date. Updates return a new document that
// shares every unchanged subtree with the old one, so the log's diff stays the size of the change.
// Pure.

import { DAY_KEYS, plannerOf, type DayKey } from '../fabric/document';
import { markdownOf } from '../fabric/text';

export { DAY_KEYS, type DayKey } from '../fabric/document';

/** The block fields the agent API reads or writes. Other fields are preserved unchanged. */
export interface Block {
  readonly id: string;
  readonly type?: string | undefined;
  readonly text?: string | undefined;
  readonly done?: boolean | undefined;
  readonly goalId?: string | undefined;
  readonly minutes?: number | undefined;
  /** A line that opens a source: the source's page id. */
  readonly page?: string | undefined;
  /** A placed point's tag (src/outline/place.ts). */
  readonly tag?: string | undefined;
  /** A placed point's values other than its name. */
  readonly values?: Readonly<Record<string, PointValue>> | undefined;
  /** Placed points and references: the point the block was placed from, its discussion and the
   *  source blocks it quotes. */
  readonly point?: PointRef | undefined;
  readonly children?: readonly Block[] | undefined;
}

/** A link a placed point's value holds: the id of the point or goal it links to, with the name it
 *  had when the link was written (src/discussion/links.ts). */
export interface PointLink {
  readonly id: string;
  readonly name: string;
}

/** A placed point's value: text, a number, or links. */
export type PointValue = string | number | readonly PointLink[];

/** Which point a block or page was placed from (src/outline/place.ts). */
export interface PointRef {
  /** The point's id: the id of the first suggestion the person accepted for it. */
  readonly id: string;
  /** The id of the discussion it came from. */
  readonly discussion: string;
  /** The ids of the source blocks its words were quoted from. */
  readonly quoted: readonly string[];
}

export interface JournalEntry {
  readonly id: string;
  readonly date: string;
  readonly blocks?: readonly Block[] | undefined;
}

export interface BoardColumn {
  readonly id: string;
  readonly name?: string | undefined;
  readonly blocks?: readonly Block[] | undefined;
}

export interface Page {
  readonly id: string;
  readonly name?: string | undefined;
  readonly kind?: string | undefined;
  readonly goals?: boolean | undefined;
  /** A placed tree's page: its top point's tag, values and where it came from. */
  readonly tag?: string | undefined;
  readonly values?: Readonly<Record<string, PointValue>> | undefined;
  readonly point?: PointRef | undefined;
  readonly items?: readonly Block[] | undefined;
  readonly entries?: readonly JournalEntry[] | undefined;
  readonly columns?: readonly BoardColumn[] | undefined;
  readonly schedule?: Readonly<Record<string, readonly Block[]>> | undefined;
  readonly tasks?:
    | readonly { readonly name?: string; readonly start?: string; readonly end?: string }[]
    | undefined;
}

export interface Week {
  readonly id?: string | undefined;
  readonly start?: string | undefined;
  readonly intention?: string | undefined;
  readonly days?: Readonly<Partial<Record<DayKey, readonly Block[]>>> | undefined;
}

export interface PlannerDocument {
  readonly week: Week;
  readonly archive?: readonly Week[] | undefined;
  readonly lists?: readonly Page[] | undefined;
  readonly settings?: { readonly goalsPageId?: string | undefined } | undefined;
}

/** A list of blocks in the document, with a label and a function that writes an updated list back. */
export interface BlockList {
  readonly label: string;
  readonly blocks: readonly Block[];
  readonly write: (doc: PlannerDocument, blocks: readonly Block[]) => PlannerDocument;
}

export const DAY_NAMES: Readonly<Record<DayKey, string>> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  weekend: 'Weekend',
  notes: 'Notes',
};

/** Validates the document as a planner and returns it unchanged, so unchanged parts keep identity. */
export const parseDocument = (document: unknown): PlannerDocument => {
  plannerOf(document);
  return document as PlannerDocument;
};

export const toRecord = (doc: PlannerDocument): Readonly<Record<string, unknown>> =>
  doc as unknown as Readonly<Record<string, unknown>>;

/** Block text is stored as inline HTML; agent text is escaped so it displays as written. */
export const escapeHtml = (text: string): string =>
  text.trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export const plainText = (block: Block): string => markdownOf(block.text ?? '');

export const normalizeName = (name: string): string => name.trim().toLowerCase();

export const dayBlocks = (week: Week, day: DayKey): readonly Block[] => week.days?.[day] ?? [];

const writeDay =
  (day: DayKey) =>
  (doc: PlannerDocument, blocks: readonly Block[]): PlannerDocument => ({
    ...doc,
    week: { ...doc.week, days: { ...doc.week.days, [day]: blocks } },
  });

const writeArchivedDay =
  (weekId: string | undefined, day: DayKey) =>
  (doc: PlannerDocument, blocks: readonly Block[]): PlannerDocument => ({
    ...doc,
    archive: (doc.archive ?? []).map((week) =>
      week.id === weekId ? { ...week, days: { ...week.days, [day]: blocks } } : week,
    ),
  });

export const updatePage = (
  doc: PlannerDocument,
  pageId: string,
  update: (page: Page) => Page,
): PlannerDocument => ({
  ...doc,
  lists: (doc.lists ?? []).map((page) => (page.id === pageId ? update(page) : page)),
});

/** Sets a scheduled date's blocks. A date with no blocks is removed, as the planner does. */
export const setScheduledBlocks = (page: Page, date: string, blocks: readonly Block[]): Page => {
  const { [date]: _previous, ...others } = page.schedule ?? {};
  return { ...page, schedule: blocks.length === 0 ? others : { ...others, [date]: blocks } };
};

const pageBlockLists = (page: Page): readonly BlockList[] => {
  const name = page.name ?? 'Untitled';
  return [
    {
      label: name,
      blocks: page.items ?? [],
      write: (doc, blocks) =>
        updatePage(doc, page.id, (current) => ({ ...current, items: blocks })),
    },
    ...(page.entries ?? []).map((entry) => ({
      label: `${name} · ${entry.date}`,
      blocks: entry.blocks ?? [],
      write: (doc: PlannerDocument, blocks: readonly Block[]) =>
        updatePage(doc, page.id, (current) => ({
          ...current,
          entries: (current.entries ?? []).map((one) =>
            one.id === entry.id ? { ...one, blocks } : one,
          ),
        })),
    })),
    ...(page.columns ?? []).map((column) => ({
      label: `${name} · ${column.name ?? 'Untitled'}`,
      blocks: column.blocks ?? [],
      write: (doc: PlannerDocument, blocks: readonly Block[]) =>
        updatePage(doc, page.id, (current) => ({
          ...current,
          columns: (current.columns ?? []).map((one) =>
            one.id === column.id ? { ...one, blocks } : one,
          ),
        })),
    })),
    ...Object.entries(page.schedule ?? {}).map(([date, blocks]) => ({
      label: `${name} · ${date}`,
      blocks,
      write: (doc: PlannerDocument, next: readonly Block[]) =>
        updatePage(doc, page.id, (current) => setScheduledBlocks(current, date, next)),
    })),
  ];
};

export const weekBlockLists = (doc: PlannerDocument): readonly BlockList[] =>
  DAY_KEYS.map((day) => ({
    label: DAY_NAMES[day],
    blocks: dayBlocks(doc.week, day),
    write: writeDay(day),
  }));

/** Returns every block list in the document: the current week, archived weeks, and every page. */
export const allBlockLists = (doc: PlannerDocument): readonly BlockList[] => [
  ...weekBlockLists(doc),
  ...(doc.archive ?? []).flatMap((week) =>
    DAY_KEYS.map((day) => ({
      label: `Week of ${week.start ?? '?'} · ${DAY_NAMES[day]}`,
      blocks: dayBlocks(week, day),
      write: writeArchivedDay(week.id, day),
    })),
  ),
  ...(doc.lists ?? []).flatMap(pageBlockLists),
];

/** A block, with the label of the list it is in. */
export interface BlockAndPlace {
  readonly block: Block;
  readonly place: string;
}

const withDescendants = (blocks: readonly Block[], place: string): readonly BlockAndPlace[] =>
  blocks.flatMap((block) => [{ block, place }, ...withDescendants(block.children ?? [], place)]);

/** Returns every block in the document, children included, each with the label of its list. */
export const everyBlock = (doc: PlannerDocument): readonly BlockAndPlace[] =>
  allBlockLists(doc).flatMap((list) => withDescendants(list.blocks, list.label));

/** Returns the ids of a block and of every block under it. */
export const idsWithin = (block: Block): readonly string[] => [
  block.id,
  ...(block.children ?? []).flatMap(idsWithin),
];

export const containsBlock = (blocks: readonly Block[], id: string): boolean =>
  blocks.some((block) => block.id === id || containsBlock(block.children ?? [], id));

export const findBlock = (blocks: readonly Block[], id: string): Block | undefined =>
  blocks
    .map((block) => (block.id === id ? block : findBlock(block.children ?? [], id)))
    .find((block) => block !== undefined);

/** Replaces the block with `id` by what `replace` returns: one block, or none to remove it. */
export const replaceBlock = (
  blocks: readonly Block[],
  id: string,
  replace: (block: Block) => readonly Block[],
): readonly Block[] =>
  containsBlock(blocks, id)
    ? blocks.flatMap((block): readonly Block[] => {
        if (block.id === id) return replace(block);
        return block.children !== undefined && containsBlock(block.children, id)
          ? [{ ...block, children: replaceBlock(block.children, id, replace) }]
          : [block];
      })
    : blocks;

export const replaceBlockInDocument = (
  doc: PlannerDocument,
  id: string,
  replace: (block: Block) => readonly Block[],
): PlannerDocument =>
  allBlockLists(doc)
    .filter((list) => containsBlock(list.blocks, id))
    .reduce((next, list) => list.write(next, replaceBlock(list.blocks, id, replace)), doc);

export interface BlockLocation {
  readonly block: Block;
  readonly list: BlockList;
  /** The nearest goal block above it, if any. */
  readonly goal?: Block;
}

const nearestGoal = (blocks: readonly Block[], id: string, goal?: Block): Block | undefined => {
  const parent = blocks.find((block) => block.id === id || containsBlock(block.children ?? [], id));
  if (parent === undefined) return undefined;
  if (parent.id === id) return goal;
  return nearestGoal(parent.children ?? [], id, parent.type === 'goal' ? parent : goal);
};

export const locateBlock = (doc: PlannerDocument, id: string): BlockLocation => {
  const list = allBlockLists(doc).find((one) => containsBlock(one.blocks, id));
  const block = list === undefined ? undefined : findBlock(list.blocks, id);
  if (list === undefined || block === undefined)
    throw new Error(`No block has id ${id}. Read the planner for block ids.`);
  const goal = nearestGoal(list.blocks, id);
  return { block, list, ...(goal === undefined ? {} : { goal }) };
};

/* ---------- goals ---------- */

export interface Goal {
  readonly block: Block;
  readonly name: string;
  readonly page: Page;
}

const collectGoalBlocks = (blocks: readonly Block[]): readonly Block[] =>
  blocks.flatMap((block) => [
    ...(block.type === 'goal' ? [block] : []),
    ...collectGoalBlocks(block.children ?? []),
  ]);

/** Uses the same rule as src/goals.ts: the page is marked for goals, is the legacy goals page, or holds
 *  a goal. */
export const isGoalsPage = (doc: PlannerDocument, page: Page): boolean =>
  page.goals === true ||
  page.id === doc.settings?.goalsPageId ||
  collectGoalBlocks(page.items ?? []).length > 0;

export const listGoals = (doc: PlannerDocument): readonly Goal[] =>
  (doc.lists ?? [])
    .filter((page) => isGoalsPage(doc, page))
    .flatMap((page) =>
      collectGoalBlocks(page.items ?? []).map((block) => ({
        block,
        name: plainText(block) || 'Untitled goal',
        page,
      })),
    );

const matchOne = <T>(matches: readonly T[], noMatch: string, ambiguous: () => string): T => {
  const [first, ...rest] = matches;
  if (first === undefined) throw new Error(noMatch);
  if (rest.length > 0) throw new Error(ambiguous());
  return first;
};

/** Finds a goal by id, by name, or by "name · page" when the name is on more than one page. */
export const findGoal = (doc: PlannerDocument, ref: string): Goal => {
  const goals = listGoals(doc);
  const byId = goals.find((goal) => goal.block.id === ref);
  if (byId !== undefined) return byId;
  const matches = goals.filter(
    (goal) =>
      normalizeName(goal.name) === normalizeName(ref) ||
      normalizeName(`${goal.name} · ${goal.page.name ?? ''}`) === normalizeName(ref),
  );
  return matchOne(
    matches,
    `No goal named "${ref}". Add it first, or read the planner for goal names.`,
    () =>
      `More than one goal is named "${ref}". Use one of: ${matches.map((goal) => `"${goal.name} · ${goal.page.name ?? ''}"`).join(', ')}.`,
  );
};

export const findPage = (doc: PlannerDocument, ref: string): Page => {
  const pages = doc.lists ?? [];
  const byId = pages.find((page) => page.id === ref);
  if (byId !== undefined) return byId;
  return matchOne(
    pages.filter((page) => normalizeName(page.name ?? '') === normalizeName(ref)),
    `No page named "${ref}". Read the planner for page names.`,
    () => `More than one page is named "${ref}". Use its id.`,
  );
};
