// Checks what an agent writes against the schema it reads with, before it is written to the log
// (EPIC.md Phase 4, "Packets" and "Trees"). Nothing here names a tag: a suggestion is checked against the tags and fields of
// the discussion's schema, whatever they are (INV-PLN-010). A comment that uses a phrasing the house
// avoids is refused (AGENTS.md directive 19, ../agent/prose.ts). A problem is thrown as an error
// whose message tells the agent what to change, as edits.ts does. Pure.

import { locateBlock, parseDocument, plainText } from '../agent/blocks';
import { findProsePatterns } from '../agent/prose';
import type { DiscussionOpening } from '../log/events';
import { fail } from './fail';
import { findDiscussion, findSchema, latestDecision, schemaInUse, suggestionsOf } from './fold';
import { describeLeftOut, leftOutOf, type LeftOut } from './growth';
import { linkablesOf, newLinkables, openLinkablesIn, withLinks, type Linkable } from './links';
import { findQuote, goalNames, knownNames, nameKey, PACKET, POINT_TEXT, pointName } from './packet';
import { PROMPT_VARIABLES, unknownVariables } from './prompts';
import type {
  Anchor,
  Discussion,
  DiscussionState,
  Field,
  InputValue,
  NewComment,
  Prompt,
  Removals,
  Schema,
  Tag,
} from './types';

export interface SuggestionInput {
  /** Its id, when it has one before it is written, as each point of a tree does. */
  readonly id?: string | undefined;
  readonly block: string;
  /** None for a plain point, whose words are its one value, text. */
  readonly tag?: string | undefined;
  /** A link field's value is a name, or a list of names. */
  readonly values: Readonly<Record<string, InputValue>>;
  /** The name of the point it sits under, or null to move a point the person has to the top. */
  readonly parent?: string | null | undefined;
  /** For each value that came from the block, the block's words it came from, by field name. */
  readonly quotes?: Readonly<Record<string, string>> | undefined;
  /** The agent's estimate, from 0 to 1, that the person will accept it. */
  readonly confidence: number;
}

export interface CommentInput {
  readonly text: string;
  readonly suggestions: readonly SuggestionInput[];
  /** Blocks the suggestions quote besides their own, which the comment brings into its
   *  discussion. */
  readonly quoted?: readonly string[] | undefined;
  /** Points outside the comment that its links can name, such as the other points of its tree. */
  readonly linkables?: readonly Linkable[] | undefined;
}

export interface DiscussionInput extends CommentInput {
  readonly blocks: readonly string[];
  /** The schema to read with. Default: the schema in use. */
  readonly schema?: string | undefined;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export { fail } from './fail';

const duplicateOf = (names: readonly string[]): string | undefined =>
  names.find((name, index) => names.indexOf(name) !== index);

const checkField = (tag: Tag) => (field: Field) => {
  const hasOptions = (field.options ?? []).length > 0;
  if (field.kind === 'choice' && !hasOptions)
    fail(`Field ${field.name} of tag ${tag.name} is a choice and needs options.`);
  if (field.kind !== 'choice' && field.options !== undefined)
    fail(`Field ${field.name} of tag ${tag.name} is not a choice, so it cannot have options.`);
};

const checkTag = (tag: Tag) => {
  const field = duplicateOf(tag.fields.map(({ name }) => name));
  if (field !== undefined) fail(`Tag ${tag.name} has two fields named ${field}.`);
  tag.fields.forEach(checkField(tag));
};

const checkPrompt = (prompt: Prompt) => {
  const unknown = unknownVariables(prompt.template);
  if (unknown.length > 0)
    fail(
      `Prompt ${prompt.name} uses {${unknown.join('}, {')}}. The prompt variables are ${PROMPT_VARIABLES.join(', ')}.`,
    );
};

/** Returns the names in `removes` that are not left out, for an error. */
const notLeftOut = (left: LeftOut, removes: Removals): readonly string[] => [
  ...(removes.tags ?? []).filter((name) => !left.tags.includes(name)),
  ...(removes.fields ?? []).filter((name) => !left.fields.includes(name)),
  ...(removes.prompts ?? []).filter((name) => !left.prompts.includes(name)),
];

/** Refuses a schema that leaves out a tag, field or prompt of its parent that `removes` doesn't list,
 *  or that lists in `removes` something it keeps or its parent doesn't have (INV-PLN-023). */
const checkRemovals = (parent: Schema, schema: Schema, removes: Removals): void => {
  const left = leftOutOf(parent, schema);
  const unlisted = describeLeftOut({
    tags: left.tags.filter((name) => !(removes.tags ?? []).includes(name)),
    fields: left.fields.filter((name) => !(removes.fields ?? []).includes(name)),
    prompts: left.prompts.filter((name) => !(removes.prompts ?? []).includes(name)),
  });
  if (unlisted !== undefined)
    fail(
      `Schema ${schema.id} leaves out ${unlisted} of ${parent.id}, its parent. To add to ${parent.id}, call add_to_schema with only what is new. To leave them out on purpose, list them in removes.`,
    );
  const extra = notLeftOut(left, removes);
  if (extra.length > 0)
    fail(
      `removes lists ${extra.join(', ')}, which ${schema.id} keeps or ${parent.id} doesn't have.`,
    );
};

/** Returns the schema a new schema names as its parent. Refuses one that doesn't exist or was
 *  withdrawn. */
const parentOf = (state: DiscussionState, id: string): Schema => {
  const parent = findSchema(state, id) ?? fail(`No schema has id ${id}.`);
  if (state.schemas[id]?.withdrawn !== undefined) fail(`Schema ${id} was withdrawn.`);
  return parent;
};

/** Checks a new schema against the schemas that exist, and returns it. `removes` lists what it
 *  leaves out of its parent on purpose. */
export const checkSchema = (
  state: DiscussionState,
  schema: Schema,
  removes: Removals = {},
): Schema => {
  if (findSchema(state, schema.id) !== undefined)
    fail(
      `A schema with id ${schema.id} exists. Define a new one, with ${schema.id} as its parent.`,
    );
  if (schema.parent !== null) checkRemovals(parentOf(state, schema.parent), schema, removes);
  const tag = duplicateOf(schema.tags.map(({ name }) => name));
  if (tag !== undefined) fail(`The schema has two tags named ${tag}.`);
  const prompt = duplicateOf(schema.prompts.map(({ name }) => name));
  if (prompt !== undefined) fail(`The schema has two prompts named ${prompt}.`);
  schema.tags.forEach(checkTag);
  schema.prompts.forEach(checkPrompt);
  return schema;
};

/** Returns what a value of the field must be, or undefined when the value is one. */
const expectedValue = (field: Field, value: InputValue): string | undefined => {
  switch (field.kind) {
    case 'link': {
      const names = typeof value === 'string' ? [value] : value;
      return typeof names === 'object' &&
        names.length > 0 &&
        names.every((name) => name.trim() !== '')
        ? undefined
        : 'the name of what it links to, or a list of names';
    }
    case 'text': {
      return typeof value === 'string' && value.trim() !== '' ? undefined : 'text';
    }
    case 'number': {
      return typeof value === 'number' && Number.isFinite(value) ? undefined : 'a number';
    }
    case 'date': {
      return typeof value === 'string' && DATE.test(value) ? undefined : 'a date as yyyy-mm-dd';
    }
    case 'choice': {
      const options = field.options ?? [];
      return typeof value === 'string' && options.includes(value)
        ? undefined
        : `one of ${options.join(', ')}`;
    }
  }
};

const checkValue =
  (tag: Tag) =>
  ([name, value]: readonly [string, InputValue]) => {
    const field =
      tag.fields.find((one) => one.name === name) ??
      fail(
        `Tag ${tag.name} has no field ${name}. Its fields: ${tag.fields.map((one) => one.name).join(', ') || 'none'}.`,
      );
    const expected = expectedValue(field, value);
    if (expected !== undefined) fail(`Field ${name} of tag ${tag.name} must be ${expected}.`);
  };

/** Names a suggestion's value in an error: a field of its tag, or a plain point's words. */
const valueLabel = (suggestion: SuggestionInput, field: string): string =>
  suggestion.tag === undefined ? 'the point’s words' : `field ${field} of tag ${suggestion.tag}`;

/** Names the blocks a quote was looked for in, for an error. */
const blocksLabel = (anchors: readonly Anchor[]): string =>
  anchors.length === 1
    ? `block ${anchors[0]?.block ?? ''}`
    : `any of the discussion’s ${String(anchors.length)} blocks`;

/** Refuses a quote for a field with no value, or one whose words are neither in one of the
 *  discussion's blocks nor in what the person wrote in the discussion (INV-PLN-018). */
const checkQuote =
  (suggestion: SuggestionInput, anchors: readonly Anchor[], personWords: readonly string[]) =>
  ([field, quote]: readonly [string, string]) => {
    if (suggestion.values[field] === undefined)
      fail(
        `${valueLabel(suggestion, field)} has a quote but no value. Give the value, or leave the quote out.`,
      );
    const isQuoted = [...anchors.map((anchor) => anchor.quote), ...personWords].some(
      (text) => findQuote(text, quote) !== undefined,
    );
    if (!isQuoted)
      fail(
        `The quote "${quote}" for ${valueLabel(suggestion, field)} is not in ${blocksLabel(anchors)} or in anything the person wrote in the discussion. Copy their own words, or leave the quote out to mark the value as inferred.`,
      );
  };

/** Refuses a plain point unless its one value is its words. */
const checkPlainPoint = (suggestion: SuggestionInput): void => {
  const fields = Object.keys(suggestion.values);
  const text = suggestion.values[POINT_TEXT];
  if (fields.length !== 1 || typeof text !== 'string' || text.trim() === '')
    fail(
      `A point with no tag has one value, ${POINT_TEXT}: its words. Give values.${POINT_TEXT}, or give a tag.`,
    );
};

const checkSuggestion =
  (schema: Schema, anchors: readonly Anchor[], personWords: readonly string[]) =>
  (suggestion: SuggestionInput) => {
    if (!anchors.some((one) => one.block === suggestion.block))
      fail(
        `The discussion is not about block ${suggestion.block}. Its blocks: ${anchors.map((one) => one.block).join(', ')}.`,
      );
    if (suggestion.tag === undefined) checkPlainPoint(suggestion);
    else {
      const tag =
        schema.tags.find((one) => one.name === suggestion.tag) ??
        fail(
          `Schema ${schema.id} has no tag ${suggestion.tag}. Its tags: ${schema.tags.map((one) => one.name).join(', ')}.`,
        );
      Object.entries(suggestion.values).forEach(checkValue(tag));
    }
    if (!(suggestion.confidence >= 0 && suggestion.confidence <= 1))
      fail(
        `Give the ${suggestion.tag ?? 'point'} suggestion a confidence from 0 to 1: how likely the person is to accept it.`,
      );
    Object.entries(suggestion.quotes ?? {}).forEach(checkQuote(suggestion, anchors, personWords));
  };

/** Refuses a parent that names no point the comment can sit under, and parts that sit under
 *  themselves or under each other. `names` holds the names outside the comment a part can sit
 *  under. */
const checkParents = (
  schema: Schema,
  suggestions: readonly SuggestionInput[],
  names: readonly string[],
): void => {
  const own = suggestions.map((suggestion) => pointName(schema, suggestion));
  const ownKeys = own.map((name) => (name === undefined ? undefined : nameKey(name)));
  const outside = new Set(names.map(nameKey));
  const parentIndex = (index: number): number => {
    const parent = suggestions[index]?.parent;
    return typeof parent === 'string' ? ownKeys.indexOf(nameKey(parent)) : -1;
  };
  suggestions.forEach(({ parent }, index) => {
    if (typeof parent !== 'string') return;
    const key = nameKey(parent);
    if (ownKeys[index] === key) fail(`The point "${parent}" can't sit under itself.`);
    if (!ownKeys.includes(key) && !outside.has(key))
      fail(
        `No point is named "${parent}". A parent is a part of this packet, a part of an earlier packet in the discussion that the person hasn't declined, or something they have.`,
      );
    const above = (at: number, seen: readonly number[]): readonly number[] =>
      at === -1 || seen.includes(at) ? seen : above(parentIndex(at), [...seen, at]);
    const chain = above(parentIndex(index), []);
    if (chain.includes(index))
      fail(`The points "${own[index] ?? ''}" and "${parent}" sit under each other.`);
  });
};

/** Refuses a packet's text unless it is one short question, or nothing (INV-PLN-013). */
const checkQuestion = (text: string): void => {
  const question = text.trim();
  const words = question.split(/\s+/).length;
  const isOneQuestion = question.endsWith('?') && question.indexOf('?') === question.length - 1;
  if (question !== '' && (!isOneQuestion || words > PACKET.questionWords))
    fail(
      `With suggestions, the comment's text is one question of at most ${PACKET.questionWords} words, or nothing. The planner draws the suggestions for the person, so leave out any summary of them.`,
    );
};

/** Refuses text that uses a phrasing the person asked agents not to use. `what` names the text in
 *  the error, such as "The comment". */
const checkPlainText = (text: string, what: string): void => {
  const found = findProsePatterns(text).find((match) => match.refuse);
  if (found !== undefined)
    fail(
      `${what} uses a phrasing the person asked agents not to use, like "${found.example}": "${found.text}". Write it plainly and send it again.`,
    );
};

/** Checks that a comment's text is plain and that its suggestions fit the schema and the
 *  discussion's blocks. `personWords` holds what the person wrote in the discussion, which a quote
 *  may also come from. Gives the comment and each suggestion an id. */
const commentOf = (
  schema: Schema,
  anchors: readonly Anchor[],
  personWords: readonly string[],
  names: readonly string[],
  outside: readonly Linkable[],
  input: CommentInput,
  newId: () => string,
): NewComment => {
  if (input.text.trim() === '' && input.suggestions.length === 0)
    fail('A comment needs text or a suggestion.');
  if (input.suggestions.length > PACKET.parts)
    fail(
      `A packet carries at most ${PACKET.parts} suggestions. Send the rest as another comment, or send them all as a tree with propose_tree, which the planner cuts into packets.`,
    );
  if (input.suggestions.length > 0) checkQuestion(input.text);
  checkPlainText(input.text, 'The comment');
  input.suggestions.forEach(checkSuggestion(schema, anchors, personWords));
  checkParents(schema, input.suggestions, names);
  const id = newId();
  const parts = input.suggestions.map((suggestion) => ({
    ...suggestion,
    id: suggestion.id ?? newId(),
  }));
  const known = [...outside, ...(input.linkables ?? [])];
  const linkables = [...known, ...newLinkables(schema, parts, known)];
  return {
    id,
    text: input.text,
    suggestions: parts.map(({ id: part, block, tag, values, parent, quotes, confidence }) => ({
      id: part,
      block,
      ...(tag === undefined ? {} : { tag }),
      values: withLinks(
        schema.tags.find(({ name }) => name === tag),
        values,
        linkables,
      ),
      ...(parent === undefined ? {} : { parent }),
      ...(quotes === undefined ? {} : { quotes }),
      confidence,
    })),
  };
};

/** Returns an anchor for each block, with its text now. Refuses a block that is not in the
 *  document. */
const anchorsFor = (document: unknown, blocks: readonly string[]): readonly Anchor[] => {
  const doc = parseDocument(document);
  return [...new Set(blocks)].map((block) => ({
    block,
    quote: plainText(locateBlock(doc, block).block),
  }));
};

/** Returns the schema a new discussion reads with: the one named, or the schema in use. Refuses one
 *  that doesn't exist or was withdrawn. */
export const schemaToReadWith = (state: DiscussionState, id: string | undefined): Schema => {
  if (id === undefined) return schemaInUse(state);
  const schema = findSchema(state, id) ?? fail(`No schema has id ${id}.`);
  if (state.schemas[id]?.withdrawn !== undefined)
    fail(`Schema ${id} was withdrawn. Read with the schema in use.`);
  return schema;
};

/** Returns a new discussion about blocks in the document, with its first comment. */
export const discussionOpening = (
  document: unknown,
  state: DiscussionState,
  input: DiscussionInput,
  newId: () => string,
): DiscussionOpening => {
  const schema = schemaToReadWith(state, input.schema);
  const anchors = anchorsFor(document, [...input.blocks, ...(input.quoted ?? [])]);
  if (anchors.length === 0) fail('A discussion needs at least one block.');
  const goals = goalNames(document);
  const names = knownNames(state, goals).map(({ name }) => name);
  const comment = commentOf(schema, anchors, [], names, linkablesOf(state, goals), input, newId);
  return { discussion: newId(), schema: schema.id, anchors, comment };
};

/** Returns what the person wrote in a discussion: their replies and the words of their
 *  revisions. */
export const personWordsIn = (discussion: Discussion): readonly string[] => [
  ...discussion.comments.flatMap(({ by, text }) => (by.startsWith('author:') ? [text] : [])),
  ...discussion.decisions.flatMap(({ words }) => (words === undefined ? [] : [words])),
];

/** Returns the names of a discussion's parts that the person hasn't declined. */
const openNamesIn = (schema: Schema, discussion: Discussion): readonly string[] =>
  suggestionsOf(discussion).flatMap((suggestion) => {
    if (latestDecision(discussion, suggestion.id)?.kind === 'declined') return [];
    const name = pointName(schema, suggestion);
    return name === undefined ? [] : [name];
  });

export interface CommentWriting {
  readonly discussion: Discussion;
  readonly comment: NewComment;
  /** The blocks the comment's suggestions cite that the discussion was not about yet. */
  readonly anchors: readonly Anchor[];
}

/** Returns a new comment in an existing discussion, named by its number or id. A suggestion may cite
 *  a block in the document that the discussion is not about yet; the comment brings it in. */
export const discussionComment = (
  document: unknown,
  state: DiscussionState,
  reference: string,
  input: CommentInput,
  newId: () => string,
): CommentWriting => {
  const discussion =
    findDiscussion(state, reference) ??
    fail(`No discussion has number or id ${reference}. Read the discussions for their numbers.`);
  const schema =
    findSchema(state, discussion.schema) ?? fail(`No schema has id ${discussion.schema}.`);
  const known = new Set(discussion.anchors.map(({ block }) => block));
  const anchors = anchorsFor(
    document,
    [...input.suggestions.map(({ block }) => block), ...(input.quoted ?? [])].filter(
      (block) => !known.has(block),
    ),
  );
  const goals = goalNames(document);
  const names = [
    ...knownNames(state, goals).map(({ name }) => name),
    ...openNamesIn(schema, discussion),
  ];
  const had = linkablesOf(state, goals);
  const comment = commentOf(
    schema,
    [...discussion.anchors, ...anchors],
    personWordsIn(discussion),
    names,
    [...had, ...openLinkablesIn(schema, discussion, had)],
    input,
    newId,
  );
  return { discussion, comment, anchors };
};
