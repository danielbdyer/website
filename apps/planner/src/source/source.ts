// Sources (EPIC.md Phase 4, "Sources and the outline"). A source is one thing given to the planner
// whole, kept as it came. It is a page of kind `source`, which says what it is, when it came and who
// it came from. Its parts are blocks, so a discussion quotes a source as it quotes any block. The day
// it came in on holds one line, of type `source`, that opens it. No edit changes a source's blocks.
// Pure.

import {
  containsBlock,
  escapeHtml,
  type Block,
  type DayKey,
  type Page,
  type PlannerDocument,
} from '../agent/blocks';

/** The kind of a page that is a source. */
export const SOURCE_KIND = 'source';

/** The type of a line in a day that opens a source. */
export const SOURCE_LINE = 'source';

/** What a source is, when it came and who it came from. */
export interface SourceInfo {
  /** What the source is made of: `text` today; later `image`, `audio` or `file`. */
  readonly medium: string;
  /** When it came, as an ISO time. */
  readonly received: string;
  /** The actor it came from: the person, or an agent whose words the person approved. */
  readonly from: string;
}

/** A page of the document, which may carry what a source is. */
export type SourcePage = Page & { readonly source?: SourceInfo | undefined };

/** A page that is a source. */
export type Source = Page & { readonly kind: typeof SOURCE_KIND; readonly source: SourceInfo };

/** A line in a day that opens a source. */
export type SourceLine = Block & { readonly page: string };

/** A text to take in as a source. */
export interface TextSource {
  readonly day: DayKey;
  readonly name: string;
  readonly paragraphs: readonly string[];
  readonly from: string;
  readonly received: string;
}

/** Blocks already in a day to move into a new source, with what the source is. */
export interface BlocksToSource {
  readonly day: DayKey;
  readonly ids: readonly string[];
  readonly name: string;
  readonly source: SourceInfo;
}

export const isSource = (page: SourcePage): page is Source =>
  page.kind === SOURCE_KIND && page.source !== undefined;

/** Returns the source pages of the document. */
export const sourcesOf = (doc: PlannerDocument): readonly Source[] =>
  ((doc.lists ?? []) as readonly SourcePage[]).filter(isSource);

/** Returns the source that holds a block, or undefined when no source does. */
export const sourceHolding = (doc: PlannerDocument, id: string): Source | undefined =>
  sourcesOf(doc).find((page) => containsBlock(page.items ?? [], id));

/** Returns whether `after` leaves the blocks of every source in `before` as they were. */
export const keepsSources = (before: PlannerDocument, after: PlannerDocument): boolean =>
  sourcesOf(before).every(
    (page) => (after.lists ?? []).find((one) => one.id === page.id)?.items === page.items,
  );

const sourceLine = (id: string, page: Source): SourceLine => ({
  id,
  type: SOURCE_LINE,
  text: escapeHtml(page.name ?? ''),
  page: page.id,
});

const dayOf = (doc: PlannerDocument, day: DayKey): readonly Block[] => doc.week.days?.[day] ?? [];

const withDay = (doc: PlannerDocument, day: DayKey, blocks: readonly Block[]): PlannerDocument => ({
  ...doc,
  week: { ...doc.week, days: { ...doc.week.days, [day]: blocks } },
});

const withPage = (doc: PlannerDocument, page: Source): PlannerDocument => ({
  ...doc,
  lists: [...(doc.lists ?? []), page],
});

/** Takes in a text as a source: a page of its paragraphs, and a line at the end of the day that
 *  opens it. */
export const takeInText = (
  doc: PlannerDocument,
  text: TextSource,
  newId: () => string,
): PlannerDocument => {
  const page: Source = {
    id: newId(),
    name: text.name.trim(),
    kind: SOURCE_KIND,
    source: { medium: 'text', received: text.received, from: text.from },
    items: text.paragraphs.map((paragraph) => ({
      id: newId(),
      type: 'text',
      text: escapeHtml(paragraph),
    })),
  };
  const day = dayOf(doc, text.day);
  return withDay(withPage(doc, page), text.day, [...day, sourceLine(newId(), page)]);
};

/** Moves blocks out of a day into a new source, in the day's order, and leaves a line that opens
 *  it where the first of them was. The blocks keep their ids, so whatever quotes them still finds
 *  them. Throws when one of them isn't in the day. */
export const moveIntoSource = (
  doc: PlannerDocument,
  move: BlocksToSource,
  newId: () => string,
): PlannerDocument => {
  const day = dayOf(doc, move.day);
  const ids = new Set(move.ids);
  const missing = move.ids.filter((id) => !day.some((block) => block.id === id));
  if (missing.length > 0) throw new Error(`Not in ${move.day}: ${missing.join(', ')}.`);
  const page: Source = {
    id: newId(),
    name: move.name.trim(),
    kind: SOURCE_KIND,
    source: move.source,
    items: day.filter((block) => ids.has(block.id)),
  };
  const first = day.findIndex((block) => ids.has(block.id));
  const kept = day.filter((block) => !ids.has(block.id));
  const line = sourceLine(newId(), page);
  return withDay(withPage(doc, page), move.day, [
    ...kept.slice(0, first),
    line,
    ...kept.slice(first),
  ]);
};

const MEDIA: Readonly<Record<string, string>> = {
  text: 'Text',
  image: 'Photo',
  audio: 'Recording',
  file: 'File',
};

const fromWhom = (from: string): string =>
  from.startsWith('agent:') ? `from ${from.slice('agent:'.length)}, approved by you` : 'from you';

/** What one part of a source is called: a paragraph of a text, otherwise a part. */
export const partName = (medium: string | undefined): string =>
  medium === 'text' ? 'paragraph' : 'part';

const countOf = (count: number, word: string): string =>
  `${String(count)} ${word}${count === 1 ? '' : 's'}`;

/** Says what a source is, how many parts it has, when it came and who it came from, such as
 *  "Text · 78 paragraphs · 10 December 2026 · from you". */
export const describeSource = (
  source: SourceInfo,
  parts: number,
  locale?: string,
  timeZone?: string,
): string =>
  [
    MEDIA[source.medium] ?? source.medium,
    countOf(parts, partName(source.medium)),
    new Date(source.received).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      ...(timeZone === undefined ? {} : { timeZone }),
    }),
    fromWhom(source.from),
  ].join(' · ');

/** Says, on a source's line in a day, how many parts it has and who it came from, such as
 *  "78 paragraphs · from you". The day the line sits in already says when it came. */
export const describeSourceLine = (source: SourceInfo, parts: number): string =>
  [countOf(parts, partName(source.medium)), fromWhom(source.from)].join(' · ');
