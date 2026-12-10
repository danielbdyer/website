// Checks what an agent writes against the schema it reads with, before it is written to the log
// (EPIC.md Phase 4, "Packets"). Nothing here names a tag: a suggestion is checked against the tags and fields of
// the discussion's schema, whatever they are (INV-PLN-010). A comment that uses a phrasing the house
// avoids is refused (AGENTS.md directive 19, ../agent/prose.ts). A problem is thrown as an error
// whose message tells the agent what to change, as edits.ts does. Pure.

import { locateBlock, parseDocument, plainText } from '../agent/blocks';
import { findProsePatterns } from '../agent/prose';
import type { DiscussionOpening } from '../log/events';
import { findDiscussion, findSchema, schemaInUse } from './fold';
import { findQuote, PACKET } from './packet';
import { PROMPT_VARIABLES, unknownVariables } from './prompts';
import type {
  Anchor,
  Discussion,
  DiscussionState,
  Field,
  FieldValue,
  NewComment,
  Prompt,
  Schema,
  Tag,
} from './types';

export interface SuggestionInput {
  readonly block: string;
  readonly tag: string;
  readonly values: Readonly<Record<string, FieldValue>>;
  /** For each value that came from the block, the block's words it came from, by field name. */
  readonly quotes?: Readonly<Record<string, string>> | undefined;
  /** The agent's estimate, from 0 to 1, that the person will accept it. */
  readonly confidence: number;
}

export interface CommentInput {
  readonly text: string;
  readonly suggestions: readonly SuggestionInput[];
}

export interface DiscussionInput extends CommentInput {
  readonly blocks: readonly string[];
  /** The schema to read with. Default: the schema in use. */
  readonly schema?: string | undefined;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Throws an error with a message for the agent. */
export const fail = (message: string): never => {
  throw new Error(message);
};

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

/** Checks a new schema against the schemas that exist, and returns it. */
export const checkSchema = (state: DiscussionState, schema: Schema): Schema => {
  if (findSchema(state, schema.id) !== undefined)
    fail(
      `A schema with id ${schema.id} exists. Define a new one, with ${schema.id} as its parent.`,
    );
  if (schema.parent !== null && findSchema(state, schema.parent) === undefined)
    fail(`No schema has id ${schema.parent}.`);
  const tag = duplicateOf(schema.tags.map(({ name }) => name));
  if (tag !== undefined) fail(`The schema has two tags named ${tag}.`);
  const prompt = duplicateOf(schema.prompts.map(({ name }) => name));
  if (prompt !== undefined) fail(`The schema has two prompts named ${prompt}.`);
  schema.tags.forEach(checkTag);
  schema.prompts.forEach(checkPrompt);
  return schema;
};

/** Returns what a value of the field must be, or undefined when the value is one. */
const expectedValue = (field: Field, value: FieldValue): string | undefined => {
  switch (field.kind) {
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
  ([name, value]: readonly [string, FieldValue]) => {
    const field =
      tag.fields.find((one) => one.name === name) ??
      fail(
        `Tag ${tag.name} has no field ${name}. Its fields: ${tag.fields.map((one) => one.name).join(', ') || 'none'}.`,
      );
    const expected = expectedValue(field, value);
    if (expected !== undefined) fail(`Field ${name} of tag ${tag.name} must be ${expected}.`);
  };

/** Refuses a quote for a field with no value, or one whose words are neither in the block nor in
 *  what the person wrote in the discussion (INV-PLN-018). */
const checkQuote =
  (suggestion: SuggestionInput, anchor: Anchor, personWords: readonly string[]) =>
  ([field, quote]: readonly [string, string]) => {
    if (suggestion.values[field] === undefined)
      fail(
        `Field ${field} of tag ${suggestion.tag} has a quote but no value. Give the value, or leave the quote out.`,
      );
    const isQuoted = [anchor.quote, ...personWords].some(
      (text) => findQuote(text, quote) !== undefined,
    );
    if (!isQuoted)
      fail(
        `The quote "${quote}" for field ${field} of tag ${suggestion.tag} is not in block ${anchor.block} or in anything the person wrote in the discussion. Copy their own words, or leave the quote out to mark the value as inferred.`,
      );
  };

const checkSuggestion =
  (schema: Schema, anchors: readonly Anchor[], personWords: readonly string[]) =>
  (suggestion: SuggestionInput) => {
    const anchor =
      anchors.find((one) => one.block === suggestion.block) ??
      fail(
        `The discussion is not about block ${suggestion.block}. Its blocks: ${anchors.map((one) => one.block).join(', ')}.`,
      );
    const tag =
      schema.tags.find((one) => one.name === suggestion.tag) ??
      fail(
        `Schema ${schema.id} has no tag ${suggestion.tag}. Its tags: ${schema.tags.map((one) => one.name).join(', ')}.`,
      );
    if (!(suggestion.confidence >= 0 && suggestion.confidence <= 1))
      fail(
        `Give the ${suggestion.tag} suggestion a confidence from 0 to 1: how likely the person is to accept it.`,
      );
    Object.entries(suggestion.values).forEach(checkValue(tag));
    Object.entries(suggestion.quotes ?? {}).forEach(checkQuote(suggestion, anchor, personWords));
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
  input: CommentInput,
  newId: () => string,
): NewComment => {
  if (input.text.trim() === '' && input.suggestions.length === 0)
    fail('A comment needs text or a suggestion.');
  if (input.suggestions.length > PACKET.parts)
    fail(
      `A packet carries at most ${PACKET.parts} suggestions. Send the rest as another comment, each quoting its own part of the block.`,
    );
  if (input.suggestions.length > 0) checkQuestion(input.text);
  checkPlainText(input.text, 'The comment');
  input.suggestions.forEach(checkSuggestion(schema, anchors, personWords));
  return {
    id: newId(),
    text: input.text,
    suggestions: input.suggestions.map(({ block, tag, values, quotes, confidence }) => ({
      id: newId(),
      block,
      tag,
      values,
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

/** Returns a new discussion about blocks in the document, with its first comment. */
export const discussionOpening = (
  document: unknown,
  state: DiscussionState,
  input: DiscussionInput,
  newId: () => string,
): DiscussionOpening => {
  const schema =
    input.schema === undefined
      ? schemaInUse(state)
      : (findSchema(state, input.schema) ?? fail(`No schema has id ${input.schema}.`));
  const anchors = anchorsFor(document, input.blocks);
  if (anchors.length === 0) fail('A discussion needs at least one block.');
  const comment = commentOf(schema, anchors, [], input, newId);
  return { discussion: newId(), schema: schema.id, anchors, comment };
};

/** Returns what the person wrote in a discussion: their replies and the words of their
 *  revisions. */
export const personWordsIn = (discussion: Discussion): readonly string[] => [
  ...discussion.comments.flatMap(({ by, text }) => (by.startsWith('author:') ? [text] : [])),
  ...discussion.decisions.flatMap(({ words }) => (words === undefined ? [] : [words])),
];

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
    input.suggestions.flatMap(({ block }) => (known.has(block) ? [] : [block])),
  );
  const comment = commentOf(
    schema,
    [...discussion.anchors, ...anchors],
    personWordsIn(discussion),
    input,
    newId,
  );
  return { discussion, comment, anchors };
};
