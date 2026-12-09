// The planner as a folder the fabric reads (DECISIONS.md D-009): one markdown file per week and one
// per page, each with frontmatter saying when it was first and last written and by whom. Made from
// the log alone, so the same log always gives the same folder, byte for byte. Pure. Written here,
// so it meets the house's bar from birth.

import { isAgent } from '@dbd/fabric/schema';
import type { PlannerEvent } from '../log/events';
import { project } from '../log/project';
import { plannerOf, type Block, type DayKey, type List, type Planner, type Week } from './document';
import { provenanceOf, type Provenance, type Authorship } from './provenance';
import { markdownOf, plainOf } from './text';

/** The folder: a path under the source's root, and what the file holds. In order of path. */
export type Folder = ReadonlyMap<string, string>;

const DAYS: readonly (readonly [DayKey, string])[] = [
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['fri', 'Friday'],
  ['weekend', 'Weekend'],
  ['notes', 'Notes'],
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** 2026-12-07 → 7 December 2026, the same on every machine. */
export const dayName = (iso: string): string => {
  const [year, month, day] = iso.split('-').map(Number);
  const name = MONTHS[(month ?? 1) - 1];
  return name === undefined || day === undefined ? iso : `${String(day)} ${name} ${String(year)}`;
};

const agentNote = (provenance: Provenance, id: string): string => {
  const written = provenance.get(id);
  return written !== undefined && isAgent(written.firstBy)
    ? ` *(added by ${written.firstBy})*`
    : '';
};

const tableOf = (rows: readonly (readonly string[])[]): readonly string[] => {
  const cells = rows.map(
    (row) =>
      `| ${row.map((cell) => markdownOf(cell).replaceAll('|', String.raw`\|`)).join(' | ')} |`,
  );
  const width = rows[0]?.length ?? 0;
  const rule = `|${' --- |'.repeat(width)}`;
  return cells.length === 0 ? [] : [cells[0] ?? '', rule, ...cells.slice(1)];
};

/** A picture kept inline is a data URL, megabytes of base64: its caption carries across, not its bytes. */
const imageOf = (block: Block): string => {
  const caption = plainOf(block.text);
  return block.src === undefined || block.src.startsWith('data:')
    ? `*[picture${caption === '' ? '' : `: ${caption}`}]*`
    : `![${caption}](${block.src})`;
};

const lineOf = (block: Block, text: string): string | undefined => {
  switch (block.type) {
    case 'todo': {
      return `- [${block.done === true ? 'x' : ' '}] ${text}`;
    }
    case 'bullet':
    case 'toggle': {
      return `- ${text}`;
    }
    case 'number': {
      return `1. ${text}`;
    }
    case 'goal': {
      return `- Goal: ${text}`;
    }
    case 'h1': {
      return `### ${text}`;
    }
    case 'h2': {
      return `#### ${text}`;
    }
    case 'text': {
      return text;
    }
    case 'rule': {
      return '* * *';
    }
    case 'image':
    case 'table':
    case 'calendar': {
      return undefined;
    }
  }
};

/** The lines a block makes of itself, before what it holds. */
const ownLines = (block: Block, text: string): readonly string[] => {
  if (block.type === 'image') return [imageOf(block)];
  if (block.type === 'table') return tableOf(block.rows ?? []);
  const line = lineOf(block, text);
  return line === undefined ? [] : [line];
};

/** A block, and what it holds, as markdown lines; a toggle's children sit indented under it. */
const blockLines = (provenance: Provenance, block: Block, depth = 0): readonly string[] => {
  const indent = '  '.repeat(depth);
  const text = markdownOf(block.text);
  const own = ownLines(block, text);
  const noted = own.map((line, index) =>
    index === 0 ? `${line}${agentNote(provenance, block.id)}` : line,
  );
  const children = (block.children ?? []).flatMap((child) =>
    blockLines(provenance, child, depth + 1),
  );
  const empty =
    text === '' && block.type !== 'image' && block.type !== 'table' && block.type !== 'rule';
  return empty && children.length === 0
    ? []
    : [...noted.map((line) => `${indent}${line}`), ...children];
};

const linesOf = (provenance: Provenance, blocks: readonly Block[]): readonly string[] =>
  blocks.flatMap((block) => blockLines(provenance, block));

/** A heading and what sits under it; nothing at all when nothing does. */
const sectionLines = (heading: string, lines: readonly string[]): readonly string[] =>
  lines.length === 0 ? [] : [`## ${heading}`, '', ...lines, ''];

/** Every id inside some blocks, nested ones too. */
const idsOf = (blocks: readonly Block[]): readonly string[] =>
  blocks.flatMap((block) => [block.id, ...idsOf(block.children ?? [])]);

const firstLine = (blocks: readonly Block[]): string =>
  blocks.map((block) => plainOf(block.text)).find((text) => text !== '') ?? '';

interface Meta {
  readonly title: string;
  readonly kind: string;
  readonly summary: string;
}

const yamlString = (value: string): string => JSON.stringify(value);

/** When anything in a file was first and last written, and by whom, from the ids it holds. */
const spanOf = (provenance: Provenance, ids: readonly string[]): readonly string[] => {
  const known = ids.flatMap((id): readonly Authorship[] => {
    const written = provenance.get(id);
    return written === undefined ? [] : [written];
  });
  if (known.length === 0) return [];
  const firsts = known.map((each) => each.first).toSorted();
  const lasts = known.map((each) => each.last).toSorted();
  const written = firsts[0] ?? '';
  const touched = lasts.at(-1) ?? '';
  const by = [...new Set(known.flatMap((each) => each.by))].toSorted();
  return [
    `written: ${yamlString(written)}`,
    `touched: ${yamlString(touched)}`,
    `by: [${by.map((actor) => yamlString(actor)).join(', ')}]`,
  ];
};

const fileOf = (meta: Meta, span: readonly string[], body: readonly string[]): string => {
  const lines = [
    '---',
    `title: ${yamlString(meta.title)}`,
    `kind: ${yamlString(meta.kind)}`,
    ...span,
    `summary: ${yamlString(meta.summary)}`,
    '---',
    '',
    `# ${meta.title}`,
    '',
    ...body,
  ];
  return `${lines.join('\n').trimEnd()}\n`;
};

const weekFile = (provenance: Provenance, week: Week): string | undefined => {
  const blocks = DAYS.flatMap(([key]) => week.days[key]);
  const body = DAYS.flatMap(([key, label]) =>
    sectionLines(label, linesOf(provenance, week.days[key])),
  );
  const intention = plainOf(week.intention ?? '');
  if (body.length === 0 && intention === '') return undefined;
  const meta = {
    title: `Week of ${dayName(week.start)}`,
    kind: 'week',
    summary: intention || firstLine(blocks),
  };
  const opening = intention === '' ? [] : [`> ${intention}`, ''];
  return fileOf(meta, spanOf(provenance, [week.id, ...idsOf(blocks)]), [...opening, ...body]);
};

/** What a page holds, in the order it shows it: its items, then its entries, columns, days or tasks.
 *  A page with nothing written in it has no file: a name alone tells a session nothing. */
const pageBody = (provenance: Provenance, list: List): readonly string[] => [
  ...linesOf(provenance, list.items),
  ...(list.items.length > 0 ? [''] : []),
  ...list.entries.flatMap((entry) =>
    sectionLines(dayName(entry.date), linesOf(provenance, entry.blocks)),
  ),
  ...list.columns.flatMap((column) =>
    sectionLines(column.name, linesOf(provenance, column.blocks)),
  ),
  ...Object.entries(list.schedule)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, blocks]) => sectionLines(dayName(date), linesOf(provenance, blocks))),
  ...list.tasks.map((task) => `- ${task.name} (${task.start} to ${task.end})`),
];

const pageIds = (list: List): readonly string[] => [
  list.id,
  ...idsOf(list.items),
  ...list.entries.flatMap((entry) => [entry.id, ...idsOf(entry.blocks)]),
  ...list.columns.flatMap((column) => [column.id, ...idsOf(column.blocks)]),
  ...Object.values(list.schedule).flatMap((blocks) => idsOf(blocks)),
  ...list.tasks.map((task) => task.id),
];

const pageFile = (provenance: Provenance, list: List): string | undefined => {
  const body = pageBody(provenance, list).filter((line) => line !== '');
  if (body.length === 0) return undefined;
  const everything = [
    ...list.items,
    ...list.entries.flatMap((entry) => entry.blocks),
    ...list.columns.flatMap((column) => column.blocks),
  ];
  const meta = {
    title: plainOf(list.name) || 'Untitled',
    kind: list.kind,
    summary: firstLine(everything),
  };
  return fileOf(meta, spanOf(provenance, pageIds(list)), pageBody(provenance, list));
};

/** A file's name from an id: the id's own characters where they are safe in a path, never a slash. */
const safeFileName = (id: string): string => id.replaceAll(/[^\w.-]/g, '_');

/** The folder for a planner document, with what the log says of who wrote what, and when. */
export const folderOfDocument = (document: Planner, provenance: Provenance): Folder => {
  const weeks = [document.week, ...document.archive].flatMap((week) => {
    const file = weekFile(provenance, week);
    return file === undefined ? [] : [[`weeks/${safeFileName(week.start)}.md`, file] as const];
  });
  const pages = document.lists.flatMap((list) => {
    const file = pageFile(provenance, list);
    return file === undefined ? [] : [[`pages/${safeFileName(list.id)}.md`, file] as const];
  });
  return new Map([...weeks, ...pages].toSorted(([a], [b]) => a.localeCompare(b)));
};

/** The folder for a planner's log: folded, then rendered. Empty when the log holds no planner yet. */
export const folderOf = (events: readonly PlannerEvent[]): Folder => {
  const { document } = project(events);
  return document === undefined
    ? new Map()
    : folderOfDocument(plannerOf(document), provenanceOf(events));
};
