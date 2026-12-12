// Draws a packet (EPIC.md Phase 4, "Packets" and "Trees"; DECISIONS.md D-014). A packet is an agent's
// comment that carries suggestions; each suggestion is one of its parts, also called a point. The
// drawing marks the words of the blocks the parts quote with each part's number. It gives each part
// its name, its values and the point it sits under. It finds the links a part's text values make: to
// another part, to a suggestion the person accepted, or to a goal. The same drawing is rendered as text
// for agents (renderPacket) and as a card in the review panel. Nothing here names a tag
// (INV-PLN-010). Pure.

import { everyBlock, parseDocument, plainText } from '../agent/blocks';
import { findSchema, latestDecision, suggestionsOf } from './fold';
import { asWords, readableValue } from './readable';
import type {
  Anchor,
  DiscussionState,
  FieldValue,
  InputValue,
  Link,
  NewComment,
  Schema,
  Suggestion,
  Tag,
} from './types';

/** A part's values, as an agent sends them or as they are kept. */
export type PointValues = Readonly<Record<string, FieldValue | InputValue>>;

/** At most this many parts in a packet, and at most this many words in its question. */
export const PACKET = { parts: 5, questionWords: 12 } as const;

/** The value a plain point, a part with no tag, holds its words in. */
export const POINT_TEXT = 'text';

const escapeWord = (word: string): string =>
  word
    .replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`)
    .replaceAll(/['‘’]/g, "['‘’]")
    .replaceAll(/["“”]/g, '["“”]');

/** Returns where a quote's words are in a text, as [start, end), ignoring case and spacing, or
 *  undefined when they are not there. */
export const findQuote = (text: string, quote: string): readonly [number, number] | undefined => {
  const words = quote.split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return undefined;
  const match = new RegExp(words.map(escapeWord).join(String.raw`\s+`), 'iu').exec(text);
  return match === null ? undefined : [match.index, match.index + match[0].length];
};

const NAME_FIELD = /(?:name|text|title)$/i;

const tagIn = (schema: Schema | undefined, name: string | undefined): Tag | undefined =>
  name === undefined ? undefined : schema?.tags.find((tag) => tag.name === name);

/** Returns a name as it is compared: trimmed, single-spaced, in lower case and with straight quotes. */
export const nameKey = (name: string): string =>
  name
    .trim()
    .replaceAll(/\s+/g, ' ')
    .replaceAll(/[\u2018\u2019]/g, "'")
    .replaceAll(/[\u201C\u201D]/g, '"')
    .toLowerCase();

const nameFieldOf = (tag: Tag | undefined, values: PointValues): string | undefined =>
  tag?.fields.find(({ name, kind }) => {
    const value = values[name];
    return (
      kind === 'text' && NAME_FIELD.test(name) && typeof value === 'string' && value.trim() !== ''
    );
  })?.name;

/** Returns a part's name: the value of its tag's first text field whose name ends in name, text or
 *  title, such as `name` or `Title`. Undefined when no such field has a value. */
export const nameOf = (tag: Tag | undefined, values: PointValues): string | undefined => {
  const field = nameFieldOf(tag, values);
  const value = field === undefined ? undefined : values[field];
  return typeof value === 'string' ? value.trim() : undefined;
};

/** Returns a part's name: a plain point's words, or the name its tag's fields give it. */
export const pointName = (
  schema: Schema | undefined,
  suggestion: { readonly tag?: string | undefined; readonly values: PointValues },
): string | undefined => {
  if (suggestion.tag !== undefined) return nameOf(tagIn(schema, suggestion.tag), suggestion.values);
  const text = suggestion.values[POINT_TEXT];
  return typeof text === 'string' && text.trim() !== '' ? text.trim() : undefined;
};

/** Returns the field that holds a part's name: a plain point's words, or its tag's name field. */
export const nameFieldIn = (
  schema: Schema | undefined,
  suggestion: { readonly tag?: string | undefined; readonly values: PointValues },
): string | undefined =>
  suggestion.tag === undefined
    ? POINT_TEXT
    : nameFieldOf(tagIn(schema, suggestion.tag), suggestion.values);

/** Says whether two named things are the same entity: their names match, and so do their tags, or
 *  one of them has no tag. */
export const isSameEntity = (
  a: { readonly name: string; readonly tag: string | undefined },
  b: { readonly name: string; readonly tag: string | undefined },
): boolean =>
  nameKey(a.name) === nameKey(b.name) &&
  (a.tag === b.tag || a.tag === undefined || b.tag === undefined);

/** Something a value can link to that the person already has: an accepted suggestion, or a goal. */
export interface KnownName {
  readonly name: string;
  /** The accepted suggestion's tag and id, or undefined for a goal. */
  readonly tag: string | undefined;
  readonly suggestion: string | undefined;
  /** A goal's block id, or undefined for an accepted suggestion. */
  readonly goal?: string | undefined;
}

/** A goal: its block's id and its text. */
export interface GoalName {
  readonly id: string;
  readonly name: string;
}

const acceptedNames = (state: DiscussionState): readonly KnownName[] =>
  Object.values(state.discussions).flatMap((discussion) => {
    const schema = findSchema(state, discussion.schema);
    return suggestionsOf(discussion).flatMap((suggestion) => {
      const accepted = latestDecision(discussion, suggestion.id)?.kind === 'accepted';
      const name = accepted ? pointName(schema, suggestion) : undefined;
      return name === undefined ? [] : [{ name, tag: suggestion.tag, suggestion: suggestion.id }];
    });
  });

/** Returns every goal in a planner document, with its block's id and its text. */
export const goalNames = (document: unknown): readonly GoalName[] =>
  everyBlock(parseDocument(document)).flatMap(({ block }) => {
    const name = plainText(block).trim();
    return block.type === 'goal' && name !== '' ? [{ id: block.id, name }] : [];
  });

/** Returns the names a packet's values can link to that the person already has: the names of the
 *  suggestions they accepted, and their goals. */
export const knownNames = (
  state: DiscussionState,
  goals: readonly GoalName[],
): readonly KnownName[] => [
  ...acceptedNames(state),
  ...goals.map(({ id, name }) => ({ name, tag: undefined, suggestion: undefined, goal: id })),
];

/** What a link goes to: a part of the packet, something the person has, or a point of an earlier
 *  packet that the person hasn't accepted yet. */
export type LinkTarget =
  | { readonly kind: 'part'; readonly number: number }
  | { readonly kind: 'known'; readonly known: KnownName }
  | { readonly kind: 'point'; readonly name: string };

/** The point a part sits under: another part of the packet, something the person has, or a point
 *  named in an earlier packet that the person has not accepted yet. */
export type ParentTarget =
  | LinkTarget
  | { readonly kind: 'named'; readonly name: string }
  | { readonly kind: 'top' };

export interface PartValue {
  readonly field: string;
  readonly value: FieldValue;
  /** The block's words the value came from, or undefined when the value is inferred. */
  readonly quote: string | undefined;
  readonly links: readonly LinkTarget[];
}

export interface Part {
  readonly number: number;
  readonly suggestion: Suggestion;
  readonly name: string | undefined;
  /** In the order of the tag's fields. */
  readonly values: readonly PartValue[];
  /** A suggestion the person accepted that is the same entity. This part updates it. */
  readonly existing: KnownName | undefined;
  readonly parent: ParentTarget | undefined;
  /** How many of the packet's parts it sits under. */
  readonly depth: number;
}

export interface MarkedSpan {
  /** Where the span starts in the block's text. */
  readonly start: number;
  readonly text: string;
  /** The numbers of the parts that quote these words, or none. */
  readonly parts: readonly number[];
}

export interface MarkedBlock {
  readonly block: string;
  /** The block's text in order: joined, the spans give it back whole. */
  readonly spans: readonly MarkedSpan[];
}

export interface PacketDrawing {
  readonly blocks: readonly MarkedBlock[];
  readonly parts: readonly Part[];
  readonly question: string;
}

interface NamedPart {
  readonly number: number;
  readonly suggestion: Suggestion;
  readonly tag: Tag | undefined;
  readonly name: string | undefined;
}

/** Splits a text value into names: at semicolons when it has any, so a name can hold a comma, and
 *  otherwise at commas. */
export const namesInText = (text: string): readonly string[] =>
  text.split(text.includes(';') ? ';' : ',');

/** Returns the names a text links to with [[Name]], as in Tana. */
export const bracketNames = (text: string): readonly string[] =>
  [...text.matchAll(/\[\[([^[\]]+)\]\]/g)].flatMap(([, name]) =>
    name === undefined ? [] : [name],
  );

/** Finds what a name links to: another part of the packet, or something the person has. */
const targetOf = (
  name: string,
  self: NamedPart,
  parts: readonly NamedPart[],
  known: readonly KnownName[],
): LinkTarget | undefined => {
  const key = nameKey(name);
  if (key === '') return undefined;
  const part = parts.find(
    (one) => one.number !== self.number && one.name !== undefined && nameKey(one.name) === key,
  );
  if (part !== undefined) return { kind: 'part', number: part.number };
  const found = known.find(
    (one) => one.suggestion !== self.suggestion.id && nameKey(one.name) === key,
  );
  return found === undefined ? undefined : { kind: 'known', known: found };
};

/** Returns the links a text value makes. Names in brackets link wherever they are. A value without
 *  brackets links by its whole names, unless it is the part's own name. */
const linksOf = (
  text: string,
  isName: boolean,
  self: NamedPart,
  parts: readonly NamedPart[],
  known: readonly KnownName[],
): readonly LinkTarget[] => {
  const bracketed = bracketNames(text);
  const names = bracketed.length > 0 || isName ? bracketed : namesInText(text);
  return names.flatMap((name) => {
    const target = targetOf(name, self, parts, known);
    return target === undefined ? [] : [target];
  });
};

const parentOf = (
  self: NamedPart,
  parts: readonly NamedPart[],
  known: readonly KnownName[],
): ParentTarget | undefined => {
  const { parent } = self.suggestion;
  if (parent === undefined) return undefined;
  if (parent === null) return { kind: 'top' };
  return targetOf(parent, self, parts, known) ?? { kind: 'named', name: parent };
};

/** Returns how many of the packet's parts a part sits under. Stops at a loop. */
const depthOf = (number: number, parents: ReadonlyMap<number, number>): number => {
  const above = (at: number, seen: readonly number[]): number => {
    const parent = parents.get(at);
    return parent === undefined || seen.includes(parent)
      ? seen.length
      : above(parent, [...seen, parent]);
  };
  return above(number, []);
};

const fieldRank = (tag: Tag | undefined, field: string): number => {
  const index = tag?.fields.findIndex(({ name }) => name === field) ?? -1;
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
};

/** Says whether a value holds text that can link: a text field of the part's tag, or a plain
 *  point's words. */
const isLinkable = (self: NamedPart, field: string): boolean =>
  self.suggestion.tag === undefined
    ? field === POINT_TEXT
    : self.tag?.fields.find((one) => one.name === field)?.kind === 'text';

/** Returns what a kept link goes to: a part of the packet, something the person has, or a point of
 *  an earlier packet. */
const linkTargetOf =
  (parts: readonly NamedPart[], known: readonly KnownName[]) =>
  (link: Link): LinkTarget => {
    const part = parts.find(({ suggestion }) => suggestion.id === link.id);
    if (part !== undefined) return { kind: 'part', number: part.number };
    const found = known.find(({ suggestion, goal }) => suggestion === link.id || goal === link.id);
    return found === undefined
      ? { kind: 'point', name: link.name }
      : { kind: 'known', known: found };
  };

/** Returns the links a value makes: its kept links, or the names in a text value. */
const valueLinks = (
  self: NamedPart,
  field: string,
  value: FieldValue,
  parts: readonly NamedPart[],
  known: readonly KnownName[],
): readonly LinkTarget[] => {
  if (typeof value === 'object') return value.map(linkTargetOf(parts, known));
  const nameField =
    self.suggestion.tag === undefined ? POINT_TEXT : nameFieldOf(self.tag, self.suggestion.values);
  return typeof value === 'string' && isLinkable(self, field)
    ? linksOf(value, field === nameField, self, parts, known)
    : [];
};

const partOf =
  (parts: readonly NamedPart[], known: readonly KnownName[]) =>
  (self: NamedPart): Omit<Part, 'depth'> => {
    const { suggestion, tag, name } = self;
    const values = Object.entries(suggestion.values)
      .toSorted(([a], [b]) => fieldRank(tag, a) - fieldRank(tag, b))
      .map(([field, value]) => ({
        field,
        value,
        quote: suggestion.quotes?.[field],
        links: valueLinks(self, field, value, parts, known),
      }));
    const existing =
      name === undefined
        ? undefined
        : known.find(
            (one) =>
              one.suggestion !== undefined &&
              one.suggestion !== suggestion.id &&
              isSameEntity(one, { name, tag: suggestion.tag }),
          );
    const parent = parentOf(self, parts, known);
    return { number: self.number, suggestion, name, values, existing, parent };
  };

interface QuotedRange {
  readonly start: number;
  readonly end: number;
  readonly part: number;
}

/** Returns the block a quote is marked in: the part's own block when its words are there, or else
 *  the first of the discussion's blocks that holds them. */
const quoteHome = (
  part: Pick<Part, 'suggestion'>,
  quote: string,
  anchors: readonly Anchor[],
): string | undefined => {
  const own = anchors.find((anchor) => anchor.block === part.suggestion.block);
  if (own !== undefined && findQuote(own.quote, quote) !== undefined) return own.block;
  return anchors.find((anchor) => findQuote(anchor.quote, quote) !== undefined)?.block;
};

const rangesIn = (
  anchor: Anchor,
  parts: readonly Part[],
  anchors: readonly Anchor[],
): readonly QuotedRange[] =>
  parts.flatMap((part) =>
    part.values.flatMap(({ quote }) => {
      if (quote === undefined || quoteHome(part, quote, anchors) !== anchor.block) return [];
      const found = findQuote(anchor.quote, quote);
      return found === undefined ? [] : [{ start: found[0], end: found[1], part: part.number }];
    }),
  );

/** Returns the blocks a packet draws: those its parts are for or quote, or every block when it has
 *  no parts. */
const drawnBlocks = (anchors: readonly Anchor[], parts: readonly Part[]): readonly Anchor[] => {
  if (parts.length === 0) return anchors;
  const cited = new Set(
    parts.flatMap((part) => [
      part.suggestion.block,
      ...part.values.flatMap(({ quote }) => {
        const home = quote === undefined ? undefined : quoteHome(part, quote, anchors);
        return home === undefined ? [] : [home];
      }),
    ]),
  );
  return anchors.filter(({ block }) => cited.has(block));
};

const sameParts = (a: MarkedSpan, b: MarkedSpan): boolean =>
  a.parts.join(',') === b.parts.join(',');

const joinSpans = (spans: readonly MarkedSpan[], span: MarkedSpan): readonly MarkedSpan[] => {
  const last = spans.at(-1);
  return last !== undefined && sameParts(last, span)
    ? [...spans.slice(0, -1), { ...last, text: last.text + span.text }]
    : [...spans, span];
};

/** Marks a block's text with the numbers of the parts that quote it. */
const markBlock = (
  anchor: Anchor,
  parts: readonly Part[],
  anchors: readonly Anchor[],
): MarkedBlock => {
  const text = anchor.quote;
  const ranges = rangesIn(anchor, parts, anchors);
  const cuts = [
    ...new Set([0, text.length, ...ranges.flatMap(({ start, end }) => [start, end])]),
  ].toSorted((a, b) => a - b);
  const spans = cuts.slice(1).map((end, index) => {
    const start = cuts[index] ?? 0;
    const quoting = ranges.flatMap((range) =>
      range.start <= start && range.end >= end ? [range.part] : [],
    );
    const parts = [...new Set(quoting)].toSorted((a, b) => a - b);
    return { start, text: text.slice(start, end), parts };
  });
  return { block: anchor.block, spans: spans.reduce(joinSpans, []) };
};

/** Draws a comment's packet over its discussion's blocks, read with its discussion's schema. */
export const drawPacket = (
  anchors: readonly Anchor[],
  schema: Schema | undefined,
  comment: Pick<NewComment, 'text' | 'suggestions'>,
  known: readonly KnownName[],
): PacketDrawing => {
  const named = comment.suggestions.map((suggestion, index) => ({
    number: index + 1,
    suggestion,
    tag: tagIn(schema, suggestion.tag),
    name: pointName(schema, suggestion),
  }));
  const linked = named.map(partOf(named, known));
  const parents = new Map(
    linked.flatMap(({ number, parent }) =>
      parent?.kind === 'part' ? [[number, parent.number] as const] : [],
    ),
  );
  const parts = linked.map((part) => ({ ...part, depth: depthOf(part.number, parents) }));
  return {
    blocks: drawnBlocks(anchors, parts).map((anchor) => markBlock(anchor, parts, anchors)),
    parts,
    question: comment.text.trim(),
  };
};

const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Returns a part's number as superscript digits, such as ¹². */
export const superscript = (number: number): string =>
  [...String(number)].map((digit) => SUPERSCRIPT_DIGITS[Number(digit)] ?? digit).join('');

const renderBlock = ({ block, spans }: MarkedBlock): string =>
  `${block}: ${spans
    .map(({ text, parts }) =>
      parts.length === 0 ? text : `[${text}]${parts.map(superscript).join('')}`,
    )
    .join('')}`;

const renderTarget = (target: LinkTarget): string => {
  switch (target.kind) {
    case 'part': {
      return ` → ${superscript(target.number)}`;
    }
    case 'known': {
      return ' ✓';
    }
    case 'point': {
      return '';
    }
  }
};

/** Renders a value's words with its links: each link's name with its mark, or the value with the
 *  marks of the names it holds after it. */
const renderLinkedValue = (value: FieldValue, links: readonly LinkTarget[]): string =>
  typeof value === 'object'
    ? value
        .map(
          (link, index) =>
            `${link.name}${renderTarget(links[index] ?? { kind: 'point', name: link.name })}`,
        )
        .join('; ')
    : `${readableValue(value)}${links.map(renderTarget).join('')}`;

const renderParent = (parent: ParentTarget): string => {
  switch (parent.kind) {
    case 'part': {
      return `, under ${superscript(parent.number)}`;
    }
    case 'known': {
      return `, under ${parent.known.name} ✓`;
    }
    case 'named':
    case 'point': {
      return `, under ${parent.name}`;
    }
    case 'top': {
      return ', to the top';
    }
  }
};

/** Renders a value. A plain point's words are shown without their field's name. */
const renderValue =
  (isPlain: boolean) =>
  ({ field, value, quote, links }: PartValue): string =>
    `${isPlain ? '' : `${asWords(field)}: `}${renderLinkedValue(value, links)}${quote === undefined ? ' (inferred)' : ''}`;

const renderPart = ({ number, suggestion, values, existing, parent, depth }: Part): string => {
  const confidence =
    suggestion.confidence === undefined ? '' : `, ${Math.round(suggestion.confidence * 100)}%`;
  const has = existing === undefined ? '' : ', updates what you have ✓';
  const under = parent === undefined ? '' : renderParent(parent);
  const isPlain = suggestion.tag === undefined;
  const shown = values.length === 0 ? 'no values' : values.map(renderValue(isPlain)).join(' · ');
  const label = isPlain ? 'Point' : asWords(suggestion.tag ?? '');
  return `${'  '.repeat(depth)}${superscript(number)} ${label}${confidence}${under}${has}: ${shown}`;
};

/** Renders a packet as text, one line for each block and one for each part. `note` adds to a part's
 *  line, such as its decision. */
export const renderPacket = (
  drawing: PacketDrawing,
  note: (part: Part) => string = () => '',
): readonly string[] => [
  ...drawing.blocks.map(renderBlock),
  ...drawing.parts.map((part) => `${renderPart(part)}${note(part)}`),
];
