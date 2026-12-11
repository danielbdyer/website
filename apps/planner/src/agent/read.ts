// Plain-text views of the planner for the agent API (EPIC.md Milestone 5): an overview, one page, an
// archived week, or a search. Every block is shown with its id, so a view can be followed by an edit
// (edits.ts). Pure.

import { isSource } from '../source/source';
import {
  allBlockLists,
  DAY_KEYS,
  DAY_NAMES,
  dayBlocks,
  findPage,
  isGoalsPage,
  listGoals,
  normalizeName,
  parseDocument,
  plainText,
  type Block,
  type DayKey,
  type Page,
  type PlannerDocument,
  type Week,
} from './blocks';

export type View =
  | { readonly kind: 'overview' }
  | { readonly kind: 'page'; readonly page: string }
  | { readonly kind: 'week'; readonly start?: string | undefined }
  | { readonly kind: 'search'; readonly query: string };

const MAX_SEARCH_RESULTS = 100;

/** Goal names by goal block id. */
type GoalNames = ReadonlyMap<string, string>;

/** Days after the week's Monday; Notes has no date. */
const DAY_OFFSETS: Readonly<Record<DayKey, number | undefined>> = {
  mon: 0,
  tue: 1,
  wed: 2,
  thu: 3,
  fri: 4,
  weekend: 5,
  notes: undefined,
};

const dayDate = (start: string | undefined, offset: number | undefined): string => {
  const monday = Date.parse(`${start ?? ''}T00:00:00Z`);
  if (offset === undefined || Number.isNaN(monday)) return '';
  return ` ${new Date(monday + offset * 86_400_000).toISOString().slice(0, 10)}`;
};

const TYPE_PREFIXES: Readonly<Record<string, string>> = {
  h1: '# ',
  h2: '## ',
  goal: 'Goal: ',
  toggle: '▸ ',
  number: '1. ',
};

const HIDDEN_TYPES = new Set(['calendar', 'image', 'table']);

/** What a block's line shows: a rule as a line, a source line as the source it opens and the page
 *  to read it on, and any other block as its text. */
const lineText = (block: Block): string => {
  if (block.type === 'rule') return '———';
  if (block.type === 'source') return `Source: ${plainText(block)}, page ${block.page ?? '?'}`;
  if (block.type === 'reference')
    return `↗ ${plainText(block)}, a reference to a point placed elsewhere`;
  const tag = block.tag === undefined ? '' : ` #${block.tag}`;
  return `${plainText(block) || '(empty)'}${tag}`;
};

const formatBlock = (block: Block, goals: GoalNames, depth: number): string => {
  const checkbox = block.type === 'todo' ? (block.done === true ? '[x] ' : '[ ] ') : '';
  const prefix = TYPE_PREFIXES[block.type ?? ''] ?? '';
  const goal = block.goalId === undefined ? undefined : goals.get(block.goalId);
  const goalSuffix = goal === undefined || block.type === 'goal' ? '' : ` · goal: ${goal}`;
  const minutes = block.minutes === undefined ? '' : ` · ${String(block.minutes)} min`;
  const text = lineText(block);
  return `${'  '.repeat(depth)}- ${checkbox}${prefix}${text} (${block.id})${goalSuffix}${minutes}`;
};

const formatBlocks = (blocks: readonly Block[], goals: GoalNames, depth = 0): readonly string[] =>
  blocks
    .filter((block) => !HIDDEN_TYPES.has(block.type ?? ''))
    .flatMap((block) => [
      formatBlock(block, goals, depth),
      ...formatBlocks(block.children ?? [], goals, depth + 1),
    ]);

const orEmpty = (lines: readonly string[]): readonly string[] =>
  lines.length === 0 ? ['(empty)'] : lines;

const formatWeek = (week: Week, goals: GoalNames): readonly string[] => [
  `# Week of ${week.start ?? 'unknown'}`,
  ...(week.intention === undefined || week.intention === ''
    ? []
    : [`Intention: ${week.intention}`]),
  ...DAY_KEYS.flatMap((day) => [
    '',
    `## ${DAY_NAMES[day]} (${day})${dayDate(week.start, DAY_OFFSETS[day])}`,
    ...orEmpty(formatBlocks(dayBlocks(week, day), goals)),
  ]),
];

const pageSummary = (page: Page): string => {
  const count = [
    page.items ?? [],
    ...(page.entries ?? []).map((entry) => entry.blocks ?? []),
    ...(page.columns ?? []).map((column) => column.blocks ?? []),
    ...Object.values(page.schedule ?? {}),
  ].reduce((sum, blocks) => sum + blocks.length, 0);
  const kind = isSource(page) ? 'source, kept as it came' : (page.kind ?? 'list');
  return `${page.name ?? 'Untitled'} (${page.id}) · ${kind} · ${String(count)} blocks`;
};

const goalNames = (doc: PlannerDocument): GoalNames =>
  new Map(listGoals(doc).map((goal) => [goal.block.id, goal.name]));

const formatOverview = (doc: PlannerDocument): string => {
  const goals = goalNames(doc);
  const pages = doc.lists ?? [];
  const goalPages = pages.filter((page) => isGoalsPage(doc, page));
  const otherPages = pages.filter((page) => !isGoalsPage(doc, page));
  const archived = (doc.archive ?? []).map((week) => week.start ?? '?');
  return [
    ...formatWeek(doc.week, goals),
    '',
    '# Goals pages',
    ...orEmpty(
      goalPages.flatMap((page) => [
        '',
        `## ${pageSummary(page)}`,
        ...formatBlocks(page.items ?? [], goals),
      ]),
    ),
    '',
    '# Other pages',
    ...orEmpty(otherPages.map((page) => `- ${pageSummary(page)}`)),
    '',
    '# Archived weeks',
    archived.length === 0 ? '(none)' : archived.join(', '),
  ].join('\n');
};

const formatPage = (page: Page, goals: GoalNames): readonly string[] => [
  `# ${pageSummary(page)}`,
  ...((page.items ?? []).length === 0 ? [] : ['', ...formatBlocks(page.items ?? [], goals)]),
  ...(page.entries ?? []).flatMap((entry) => [
    '',
    `## Entry ${entry.date} (${entry.id})`,
    ...orEmpty(formatBlocks(entry.blocks ?? [], goals)),
  ]),
  ...(page.columns ?? []).flatMap((column) => [
    '',
    `## Column ${column.name ?? 'Untitled'} (${column.id})`,
    ...orEmpty(formatBlocks(column.blocks ?? [], goals)),
  ]),
  ...Object.entries(page.schedule ?? {})
    .toSorted(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, blocks]) => ['', `## Scheduled ${date}`, ...formatBlocks(blocks, goals)]),
  ...(page.tasks ?? []).map(
    (task) => `- ${task.name ?? 'Untitled'}: ${task.start ?? '?'} to ${task.end ?? '?'}`,
  ),
];

const formatArchivedWeek = (doc: PlannerDocument, start: string | undefined): string => {
  const archive = doc.archive ?? [];
  const week = archive.find((one) => one.start === start);
  if (week !== undefined) return formatWeek(week, goalNames(doc)).join('\n');
  if (start === undefined || start === doc.week.start)
    return formatWeek(doc.week, goalNames(doc)).join('\n');
  const starts = archive.map((one) => one.start ?? '?').join(', ');
  return `No archived week starts ${start}. Archived weeks start: ${starts || 'none'}.`;
};

const searchBlocks = (doc: PlannerDocument, query: string): string => {
  const goals = goalNames(doc);
  const needle = normalizeName(query);
  const matching = (blocks: readonly Block[]): readonly Block[] =>
    blocks.flatMap((block) => [
      ...(normalizeName(plainText(block)).includes(needle) ? [block] : []),
      ...matching(block.children ?? []),
    ]);
  const results = allBlockLists(doc).flatMap((list) =>
    matching(list.blocks).map((block) => `${formatBlock(block, goals, 0)} · in ${list.label}`),
  );
  if (results.length === 0) return `No blocks match "${query}".`;
  const overflow =
    results.length > MAX_SEARCH_RESULTS
      ? [`(${String(results.length - MAX_SEARCH_RESULTS)} more not shown)`]
      : [];
  return [...results.slice(0, MAX_SEARCH_RESULTS), ...overflow].join('\n');
};

export const renderView = (document: unknown, view: View): string => {
  const doc = parseDocument(document);
  switch (view.kind) {
    case 'overview': {
      return formatOverview(doc);
    }
    case 'page': {
      return formatPage(findPage(doc, view.page), goalNames(doc)).join('\n');
    }
    case 'week': {
      return formatArchivedWeek(doc, view.start);
    }
    case 'search': {
      return searchBlocks(doc, view.query);
    }
  }
};
