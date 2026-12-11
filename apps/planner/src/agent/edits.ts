// Edits to the planner document for the agent API (EPIC.md Milestone 5). Each edit takes a document and
// returns a new one plus a summary of what changed. The server diffs the two documents into ops
// (src/log/ops.ts) and appends them as one event by the agent, so an agent's edit syncs like any other
// change.
//
// Goals follow the planner's existing model: a goal is a block of type `goal` on a goals page, and a
// block links to a goal by holding its id in `goalId`. A block on a day with a `goalId` also shows under
// that goal. A block with a goal and no target is added to the goal's own children. Fields an edit does
// not name are left unchanged. Pure.

import {
  containsBlock,
  DAY_NAMES,
  escapeHtml,
  findGoal,
  findPage,
  listGoals,
  locateBlock,
  normalizeName,
  parseDocument,
  plainText,
  replaceBlockInDocument,
  setScheduledBlocks,
  toRecord,
  updatePage,
  weekBlockLists,
  type Block,
  type DayKey,
  type JournalEntry,
  type Page,
  type PlannerDocument,
} from './blocks';
import { keepsSources } from '../source/source';

/** Where a block goes. Name exactly one of `day`, `page` or `parent`. */
export interface Target {
  readonly day?: DayKey | undefined;
  readonly page?: string | undefined;
  /** With `page`: the journal entry for this date (yyyy-mm-dd), created if missing. */
  readonly entry?: string | undefined;
  /** With `page`: the board column, by name or id. */
  readonly column?: string | undefined;
  /** With `page`: the page's scheduled blocks for this date (yyyy-mm-dd). */
  readonly date?: string | undefined;
  /** The id of the block to nest under. */
  readonly parent?: string | undefined;
}

/** Position within the target list. Defaults to the end. */
export interface Position {
  readonly after?: string | undefined;
  readonly first?: boolean | undefined;
}

export const BLOCK_TYPES = [
  'todo',
  'bullet',
  'number',
  'toggle',
  'text',
  'h1',
  'h2',
  'goal',
  'rule',
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export const PAGE_KINDS = ['doc', 'list', 'journal', 'board'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

export interface NewBlock extends Target, Position {
  readonly text: string;
  readonly type?: BlockType | undefined;
  readonly done?: boolean | undefined;
  /** The goal this block links to, by id or name. */
  readonly goal?: string | undefined;
  readonly minutes?: number | undefined;
}

export type Edit =
  | { readonly kind: 'add-blocks'; readonly blocks: readonly NewBlock[] }
  | {
      readonly kind: 'update-block';
      readonly id: string;
      readonly text?: string | undefined;
      readonly done?: boolean | undefined;
      readonly type?: BlockType | undefined;
      /** A goal by id or name; null unlinks the block from its goal. */
      readonly goal?: string | null | undefined;
      /** null removes the estimate. */
      readonly minutes?: number | null | undefined;
    }
  | ({ readonly kind: 'move-block'; readonly id: string } & Target & Position)
  | { readonly kind: 'remove-block'; readonly id: string }
  | { readonly kind: 'add-goal'; readonly page: string; readonly name: string }
  | {
      readonly kind: 'add-page';
      readonly name: string;
      readonly pageKind?: PageKind | undefined;
      readonly goals?: boolean | undefined;
      readonly columns?: readonly string[] | undefined;
    }
  | { readonly kind: 'rename-page'; readonly page: string; readonly name: string }
  | { readonly kind: 'set-intention'; readonly text: string };

export interface EditResult {
  readonly document: Readonly<Record<string, unknown>>;
  readonly summary: string;
}

type UpdateBlocks = (blocks: readonly Block[]) => readonly Block[];

/** A target resolved against a document. `document` differs from the input if a journal entry was
 *  created. */
interface ResolvedTarget {
  readonly document: PlannerDocument;
  readonly description: string;
  readonly update: (doc: PlannerDocument, update: UpdateBlocks) => PlannerDocument;
}

const result = (doc: PlannerDocument, summary: string): EditResult => ({
  document: toRecord(doc),
  summary,
});

const insertBlock = (
  blocks: readonly Block[],
  block: Block,
  position: Position,
): readonly Block[] => {
  if (position.first === true) return [block, ...blocks];
  if (position.after === undefined) return [...blocks, block];
  const index = blocks.findIndex((other) => other.id === position.after);
  if (index === -1) throw new Error(`No block ${position.after} in the target list.`);
  return [...blocks.slice(0, index + 1), block, ...blocks.slice(index + 1)];
};

const childrenTarget = (doc: PlannerDocument, parentId: string): ResolvedTarget => {
  const { block } = locateBlock(doc, parentId);
  return {
    document: doc,
    description: `under "${plainText(block)}"`,
    update: (current, update) =>
      replaceBlockInDocument(current, parentId, (parent) => [
        { ...parent, children: update(parent.children ?? []) },
      ]),
  };
};

const dayTarget = (doc: PlannerDocument, day: DayKey): ResolvedTarget => {
  const list = weekBlockLists(doc).find((one) => one.label === DAY_NAMES[day]);
  return {
    document: doc,
    description: `on ${DAY_NAMES[day]}`,
    update: (current, update) =>
      list?.write(current, update(current.week.days?.[day] ?? [])) ?? current,
  };
};

/** Inserts a journal entry in date order, newest first, as the planner stores them. */
const insertEntry = (page: Page, entry: JournalEntry): Page => {
  const entries = page.entries ?? [];
  const found = entries.findIndex((other) => other.date < entry.date);
  const index = found === -1 ? entries.length : found;
  return { ...page, entries: [...entries.slice(0, index), entry, ...entries.slice(index)] };
};

const journalEntryTarget = (
  doc: PlannerDocument,
  page: Page,
  date: string,
  newId: () => string,
): ResolvedTarget => {
  const existing = (page.entries ?? []).find((entry) => entry.date === date);
  const entry: JournalEntry = existing ?? { id: newId(), date, blocks: [] };
  return {
    document:
      existing === undefined
        ? updatePage(doc, page.id, (current) => insertEntry(current, entry))
        : doc,
    description: `in ${page.name ?? 'Untitled'}, entry ${date}`,
    update: (current, update) =>
      updatePage(current, page.id, (currentPage) => ({
        ...currentPage,
        entries: (currentPage.entries ?? []).map((one) =>
          one.id === entry.id ? { ...one, blocks: update(one.blocks ?? []) } : one,
        ),
      })),
  };
};

const boardColumnTarget = (doc: PlannerDocument, page: Page, ref: string): ResolvedTarget => {
  const columns = page.columns ?? [];
  const column = columns.find(
    (one) => one.id === ref || normalizeName(one.name ?? '') === normalizeName(ref),
  );
  if (column === undefined) {
    const names = columns.map((one) => one.name ?? one.id).join(', ') || 'none';
    throw new Error(`Page ${page.name ?? page.id} has no column "${ref}". Columns: ${names}.`);
  }
  return {
    document: doc,
    description: `in ${page.name ?? 'Untitled'}, column ${column.name ?? column.id}`,
    update: (current, update) =>
      updatePage(current, page.id, (currentPage) => ({
        ...currentPage,
        columns: (currentPage.columns ?? []).map((one) =>
          one.id === column.id ? { ...one, blocks: update(one.blocks ?? []) } : one,
        ),
      })),
  };
};

const scheduleTarget = (doc: PlannerDocument, page: Page, date: string): ResolvedTarget => ({
  document: doc,
  description: `in ${page.name ?? 'Untitled'}, scheduled ${date}`,
  update: (current, update) =>
    updatePage(current, page.id, (currentPage) =>
      setScheduledBlocks(currentPage, date, update(currentPage.schedule?.[date] ?? [])),
    ),
});

const pageTarget = (doc: PlannerDocument, target: Target, newId: () => string): ResolvedTarget => {
  const page = findPage(doc, target.page ?? '');
  if (target.entry !== undefined) return journalEntryTarget(doc, page, target.entry, newId);
  if (target.column !== undefined) return boardColumnTarget(doc, page, target.column);
  if (target.date !== undefined) return scheduleTarget(doc, page, target.date);
  return {
    document: doc,
    description: `on ${page.name ?? 'Untitled'}`,
    update: (current, update) =>
      updatePage(current, page.id, (currentPage) => ({
        ...currentPage,
        items: update(currentPage.items ?? []),
      })),
  };
};

/** Resolves a target, or returns undefined if it names none. Throws if it names more than one. */
const resolveTarget = (
  doc: PlannerDocument,
  target: Target,
  newId: () => string,
): ResolvedTarget | undefined => {
  const named = [target.day, target.page, target.parent].filter((one) => one !== undefined);
  if (named.length > 1) throw new Error('Give only one of day, page or parent.');
  if (target.parent !== undefined) return childrenTarget(doc, target.parent);
  if (target.day !== undefined) return dayTarget(doc, target.day);
  if (target.page !== undefined) return pageTarget(doc, target, newId);
  return undefined;
};

const createBlock = (spec: NewBlock, id: string, goalId: string | undefined): Block => {
  const type = spec.type ?? 'todo';
  return {
    id,
    type,
    text: type === 'rule' ? '' : escapeHtml(spec.text),
    ...(type === 'todo' ? { done: spec.done ?? false } : {}),
    ...(type === 'goal' ? { children: [] } : {}),
    ...(goalId === undefined ? {} : { goalId }),
    ...(spec.minutes === undefined ? {} : { minutes: spec.minutes }),
  };
};

const addBlock = (doc: PlannerDocument, spec: NewBlock, newId: () => string) => {
  if (spec.text.trim() === '' && spec.type !== 'rule') throw new Error('A block needs text.');
  const goal = spec.goal === undefined ? undefined : findGoal(doc, spec.goal);
  // With no target, a block with a goal goes into the goal's own children.
  const target =
    resolveTarget(doc, spec, newId) ??
    (goal === undefined ? undefined : childrenTarget(doc, goal.block.id));
  if (target === undefined) throw new Error('Give a day, page, parent or goal for each block.');
  const block = createBlock(spec, newId(), goal?.block.id);
  const goalNote = goal === undefined ? '' : `, goal ${goal.name}`;
  return {
    doc: target.update(target.document, (blocks) => insertBlock(blocks, block, spec)),
    summary: `Added "${plainText(block)}" (${block.id}) ${target.description}${goalNote}.`,
  };
};

const addBlocks = (
  doc: PlannerDocument,
  specs: readonly NewBlock[],
  newId: () => string,
): EditResult => {
  if (specs.length === 0) throw new Error('Give at least one block.');
  const final = specs.reduce<{
    readonly doc: PlannerDocument;
    readonly summaries: readonly string[];
  }>(
    (state, spec) => {
      const added = addBlock(state.doc, spec, newId);
      return { doc: added.doc, summaries: [...state.summaries, added.summary] };
    },
    { doc, summaries: [] },
  );
  return result(final.doc, final.summaries.join('\n'));
};

type UpdateBlock = Extract<Edit, { kind: 'update-block' }>;

const setGoal = (block: Block, goal: string | null | undefined, doc: PlannerDocument): Block => {
  if (goal === undefined) return block;
  const { goalId: _previous, ...rest } = block;
  return goal === null ? rest : { ...rest, goalId: findGoal(doc, goal).block.id };
};

const setMinutes = (block: Block, minutes: number | null | undefined): Block => {
  if (minutes === undefined) return block;
  const { minutes: _previous, ...rest } = block;
  return minutes === null ? rest : { ...rest, minutes };
};

const applyUpdate = (block: Block, edit: UpdateBlock, doc: PlannerDocument): Block => {
  const becomesTodo = edit.type === 'todo' && block.done === undefined && edit.done === undefined;
  const updated: Block = {
    ...block,
    ...(edit.text === undefined ? {} : { text: escapeHtml(edit.text) }),
    ...(edit.type === undefined ? {} : { type: edit.type }),
    ...(edit.done === undefined ? {} : { done: edit.done }),
    ...(becomesTodo ? { done: false } : {}),
  };
  return setMinutes(setGoal(updated, edit.goal, doc), edit.minutes);
};

const updateBlock = (doc: PlannerDocument, edit: UpdateBlock): EditResult => {
  const { block } = locateBlock(doc, edit.id);
  const updated = applyUpdate(block, edit, doc);
  return result(
    replaceBlockInDocument(doc, edit.id, () => [updated]),
    `Updated "${plainText(updated)}" (${updated.id}).`,
  );
};

type MoveBlock = Extract<Edit, { kind: 'move-block' }>;

/** Moves a block and its children. A block moved out of a goal's children keeps that goal. */
const moveBlock = (doc: PlannerDocument, edit: MoveBlock, newId: () => string): EditResult => {
  const { block, goal } = locateBlock(doc, edit.id);
  const intoItself =
    edit.parent === edit.id ||
    (edit.parent !== undefined && containsBlock(block.children ?? [], edit.parent));
  if (intoItself) throw new Error('A block cannot be moved under itself.');
  const moving: Block =
    block.goalId === undefined && goal !== undefined ? { ...block, goalId: goal.id } : block;
  const withoutBlock = replaceBlockInDocument(doc, edit.id, () => []);
  const target = resolveTarget(withoutBlock, edit, newId);
  if (target === undefined) throw new Error('Give a day, page or parent to move the block to.');
  return result(
    target.update(target.document, (blocks) => insertBlock(blocks, moving, edit)),
    `Moved "${plainText(moving)}" (${moving.id}) ${target.description}.`,
  );
};

const removeBlock = (doc: PlannerDocument, id: string): EditResult => {
  const { block, list } = locateBlock(doc, id);
  const childCount = (block.children ?? []).length;
  const children = childCount === 0 ? '' : ` and its ${String(childCount)} child blocks`;
  return result(
    replaceBlockInDocument(doc, id, () => []),
    `Removed "${plainText(block)}" (${id})${children} from ${list.label}.`,
  );
};

/** Adds a goal to the named page, creating it as a goals page if missing. An existing goal is kept. */
const addGoal = (
  doc: PlannerDocument,
  pageName: string,
  name: string,
  newId: () => string,
): EditResult => {
  if (pageName.trim() === '' || name.trim() === '') throw new Error('Give a page and a goal name.');
  const page = (doc.lists ?? []).find(
    (list) => normalizeName(list.name ?? '') === normalizeName(pageName),
  );
  const existing = listGoals(doc).find(
    (goal) => goal.page.id === page?.id && normalizeName(goal.name) === normalizeName(name),
  );
  if (existing !== undefined)
    return result(
      doc,
      `Goal ${existing.name} (${existing.block.id}) already exists on ${pageName}.`,
    );
  const goal: Block = { id: newId(), type: 'goal', text: escapeHtml(name), children: [] };
  if (page !== undefined)
    return result(
      updatePage(doc, page.id, (current) => ({
        ...current,
        goals: true,
        items: [...(current.items ?? []), goal],
      })),
      `Added goal ${name.trim()} (${goal.id}) to ${page.name ?? pageName}.`,
    );
  const newPage: Page = {
    id: newId(),
    name: pageName.trim(),
    kind: 'doc',
    goals: true,
    items: [goal],
  };
  return result(
    { ...doc, lists: [...(doc.lists ?? []), newPage] },
    `Added goal ${name.trim()} (${goal.id}) to new goals page ${newPage.name ?? ''} (${newPage.id}).`,
  );
};

type AddPage = Extract<Edit, { kind: 'add-page' }>;

const addPage = (doc: PlannerDocument, edit: AddPage, newId: () => string): EditResult => {
  const name = edit.name.trim();
  if (name === '') throw new Error('A page needs a name.');
  if ((doc.lists ?? []).some((page) => normalizeName(page.name ?? '') === normalizeName(name)))
    throw new Error(`A page named "${name}" already exists.`);
  const kind = edit.pageKind ?? 'doc';
  const columns = edit.columns ?? (kind === 'board' ? ['To do', 'Doing', 'Done'] : []);
  const page: Page = {
    id: newId(),
    name,
    kind,
    items: [],
    ...(edit.goals === true ? { goals: true } : {}),
    ...(kind === 'journal' ? { entries: [] } : {}),
    ...(kind === 'board'
      ? { columns: columns.map((title) => ({ id: newId(), name: title.trim(), blocks: [] })) }
      : {}),
  };
  return result(
    { ...doc, lists: [...(doc.lists ?? []), page] },
    `Created page ${name} (${page.id}).`,
  );
};

const renamePage = (doc: PlannerDocument, ref: string, name: string): EditResult => {
  const page = findPage(doc, ref);
  if (name.trim() === '') throw new Error('A page needs a name.');
  return result(
    updatePage(doc, page.id, (current) => ({ ...current, name: name.trim() })),
    `Renamed ${page.name ?? 'page'} to ${name.trim()}.`,
  );
};

/** Sets the current week's intention, stored as plain text. Empty text clears it. */
const setIntention = (doc: PlannerDocument, text: string): EditResult => {
  const { intention: _previous, ...week } = doc.week;
  const intention = text.trim();
  return result(
    { ...doc, week: intention === '' ? week : { ...week, intention } },
    intention === ''
      ? 'Cleared the week’s intention.'
      : `Set the week’s intention to "${intention}".`,
  );
};

const editDocument = (doc: PlannerDocument, edit: Edit, newId: () => string): EditResult => {
  switch (edit.kind) {
    case 'add-blocks': {
      return addBlocks(doc, edit.blocks, newId);
    }
    case 'update-block': {
      return updateBlock(doc, edit);
    }
    case 'move-block': {
      return moveBlock(doc, edit, newId);
    }
    case 'remove-block': {
      return removeBlock(doc, edit.id);
    }
    case 'add-goal': {
      return addGoal(doc, edit.page, edit.name, newId);
    }
    case 'add-page': {
      return addPage(doc, edit, newId);
    }
    case 'rename-page': {
      return renamePage(doc, edit.page, edit.name);
    }
    case 'set-intention': {
      return setIntention(doc, edit.text);
    }
  }
};

/** Applies one edit. Throws with a message for the agent when the edit cannot be applied, or when it
 *  would change a source's blocks: a source keeps its words as they came. */
export const applyEdit = (document: unknown, edit: Edit, newId: () => string): EditResult => {
  const doc = parseDocument(document);
  const edited = editDocument(doc, edit, newId);
  if (!keepsSources(doc, parseDocument(edited.document)))
    throw new Error(
      'A source keeps its words as they came, so no edit changes its blocks. Quote it in a discussion instead.',
    );
  return edited;
};
