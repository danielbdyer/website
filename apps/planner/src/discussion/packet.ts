// Draws a packet (EPIC.md Phase 4, "Packets"; DECISIONS.md D-014). A packet is an agent's comment that
// carries suggestions; each suggestion is one of its parts. The drawing marks the words of the block
// each part quotes with the part's number. It gives each part its name and its values, and finds the
// links a part's text values make: to another part, to a suggestion the person accepted, or to a goal.
// The same drawing is rendered as text for agents (renderPacket) and as a card in the review panel.
// Nothing here names a tag (INV-PLN-010). Pure.

import { everyBlock, parseDocument, plainText } from '../agent/blocks';
import { findSchema, latestDecision, suggestionsOf } from './fold';
import { asWords, readableValue } from './readable';
import type {
  Anchor,
  DiscussionState,
  FieldValue,
  NewComment,
  Schema,
  Suggestion,
  Tag,
} from './types';

/** At most this many parts in a packet, and at most this many words in its question. */
export const PACKET = { parts: 8, questionWords: 12 } as const;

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

/** Returns a name as it is compared: trimmed, single-spaced and in lower case. */
export const nameKey = (name: string): string => name.trim().replaceAll(/\s+/g, ' ').toLowerCase();

const nameFieldOf = (
  tag: Tag | undefined,
  values: Readonly<Record<string, FieldValue>>,
): string | undefined =>
  tag?.fields.find(({ name, kind }) => {
    const value = values[name];
    return (
      kind === 'text' && NAME_FIELD.test(name) && typeof value === 'string' && value.trim() !== ''
    );
  })?.name;

/** Returns a part's name: the value of its tag's first text field whose name ends in name, text or
 *  title, such as `name` or `Title`. Undefined when no such field has a value. */
export const nameOf = (
  tag: Tag | undefined,
  values: Readonly<Record<string, FieldValue>>,
): string | undefined => {
  const field = nameFieldOf(tag, values);
  return field === undefined ? undefined : String(values[field]).trim();
};

/** Something a value can link to that the person already has: an accepted suggestion, or a goal. */
export interface KnownName {
  readonly name: string;
  /** The accepted suggestion's tag and id, or undefined for a goal. */
  readonly tag: string | undefined;
  readonly suggestion: string | undefined;
}

const tagIn = (schema: Schema | undefined, name: string): Tag | undefined =>
  schema?.tags.find((tag) => tag.name === name);

const acceptedNames = (state: DiscussionState): readonly KnownName[] =>
  Object.values(state.discussions).flatMap((discussion) => {
    const schema = findSchema(state, discussion.schema);
    return suggestionsOf(discussion).flatMap((suggestion) => {
      const accepted = latestDecision(discussion, suggestion.id)?.kind === 'accepted';
      const name = accepted ? nameOf(tagIn(schema, suggestion.tag), suggestion.values) : undefined;
      return name === undefined ? [] : [{ name, tag: suggestion.tag, suggestion: suggestion.id }];
    });
  });

/** Returns the text of every goal in a planner document. */
export const goalNames = (document: unknown): readonly string[] =>
  everyBlock(parseDocument(document)).flatMap(({ block }) => {
    const text = plainText(block).trim();
    return block.type === 'goal' && text !== '' ? [text] : [];
  });

/** Returns the names a packet's values can link to that the person already has: the names of the
 *  suggestions they accepted, and their goals. */
export const knownNames = (
  state: DiscussionState,
  goals: readonly string[],
): readonly KnownName[] => [
  ...acceptedNames(state),
  ...goals.map((name) => ({ name, tag: undefined, suggestion: undefined })),
];

export type LinkTarget =
  | { readonly kind: 'part'; readonly number: number }
  | { readonly kind: 'known'; readonly known: KnownName };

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
  /** A suggestion the person accepted with the same tag and name. This part updates it. */
  readonly existing: KnownName | undefined;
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

/** Splits a value into names: at semicolons when it has any, so a name can hold a comma, and
 *  otherwise at commas. */
const namesIn = (text: string): readonly string[] => text.split(text.includes(';') ? ';' : ',');

const linksOf = (
  text: string,
  self: NamedPart,
  parts: readonly NamedPart[],
  known: readonly KnownName[],
): readonly LinkTarget[] =>
  namesIn(text).flatMap((piece): readonly LinkTarget[] => {
    const key = nameKey(piece);
    if (key === '') return [];
    const part = parts.find(
      (one) => one.number !== self.number && one.name !== undefined && nameKey(one.name) === key,
    );
    if (part !== undefined) return [{ kind: 'part', number: part.number }];
    const found = known.find(
      (one) => one.suggestion !== self.suggestion.id && nameKey(one.name) === key,
    );
    return found === undefined ? [] : [{ kind: 'known', known: found }];
  });

const fieldRank = (tag: Tag | undefined, field: string): number => {
  const index = tag?.fields.findIndex(({ name }) => name === field) ?? -1;
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
};

const partOf =
  (parts: readonly NamedPart[], known: readonly KnownName[]) =>
  (self: NamedPart): Part => {
    const { suggestion, tag, name } = self;
    const nameField = nameFieldOf(tag, suggestion.values);
    const values = Object.entries(suggestion.values)
      .toSorted(([a], [b]) => fieldRank(tag, a) - fieldRank(tag, b))
      .map(([field, value]) => {
        const canLink =
          field !== nameField &&
          typeof value === 'string' &&
          tag?.fields.find((one) => one.name === field)?.kind === 'text';
        return {
          field,
          value,
          quote: suggestion.quotes?.[field],
          links: canLink ? linksOf(value, self, parts, known) : [],
        };
      });
    const existing =
      name === undefined
        ? undefined
        : known.find(
            (one) =>
              one.tag === suggestion.tag &&
              one.suggestion !== suggestion.id &&
              nameKey(one.name) === nameKey(name),
          );
    return { number: self.number, suggestion, name, values, existing };
  };

interface QuotedRange {
  readonly start: number;
  readonly end: number;
  readonly part: number;
}

const rangesIn = (anchor: Anchor, parts: readonly Part[]): readonly QuotedRange[] =>
  parts.flatMap((part) =>
    part.suggestion.block === anchor.block
      ? part.values.flatMap(({ quote }) => {
          const found = quote === undefined ? undefined : findQuote(anchor.quote, quote);
          return found === undefined ? [] : [{ start: found[0], end: found[1], part: part.number }];
        })
      : [],
  );

const sameParts = (a: MarkedSpan, b: MarkedSpan): boolean =>
  a.parts.join(',') === b.parts.join(',');

const joinSpans = (spans: readonly MarkedSpan[], span: MarkedSpan): readonly MarkedSpan[] => {
  const last = spans.at(-1);
  return last !== undefined && sameParts(last, span)
    ? [...spans.slice(0, -1), { ...last, text: last.text + span.text }]
    : [...spans, span];
};

/** Marks a block's text with the numbers of the parts that quote it. */
const markBlock = (anchor: Anchor, parts: readonly Part[]): MarkedBlock => {
  const text = anchor.quote;
  const ranges = rangesIn(anchor, parts);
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
  const named = comment.suggestions.map((suggestion, index) => {
    const tag = tagIn(schema, suggestion.tag);
    return { number: index + 1, suggestion, tag, name: nameOf(tag, suggestion.values) };
  });
  const parts = named.map(partOf(named, known));
  return {
    blocks: anchors.map((anchor) => markBlock(anchor, parts)),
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

const renderTarget = (target: LinkTarget): string =>
  target.kind === 'part' ? ` → ${superscript(target.number)}` : ' ✓';

const renderValue = ({ field, value, quote, links }: PartValue): string =>
  `${asWords(field)}: ${readableValue(value)}${links.map(renderTarget).join('')}${quote === undefined ? ' (inferred)' : ''}`;

const renderPart = ({ number, suggestion, values, existing }: Part): string => {
  const confidence =
    suggestion.confidence === undefined ? '' : `, ${Math.round(suggestion.confidence * 100)}%`;
  const has = existing === undefined ? '' : ', updates what you have ✓';
  const shown = values.length === 0 ? 'no values' : values.map(renderValue).join(' · ');
  return `${superscript(number)} ${asWords(suggestion.tag)}${confidence}${has}: ${shown}`;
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
