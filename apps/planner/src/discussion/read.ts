// Plain-text views of schemas and discussions for the MCP server (EPIC.md Phase 4): the schema in
// use, the discussions, the blocks no discussion is about yet, and a filled prompt. Every block is
// shown with its id, and every discussion and packet with its number, so a view can be followed by a
// comment. Pure.

import { everyBlock, parseDocument, plainText } from '../agent/blocks';
import { REFERENCE_LINE } from '../outline/place';
import type { Provenance } from '../fabric/provenance';
import { fail } from './check';
import {
  discussedBlocks,
  findSchema,
  latestDecision,
  packetsOf,
  proposedSchema,
  schemaInUse,
} from './fold';
import { drawPacket, renderPacket, type KnownName, type Part } from './packet';
import { describeTags, fillTemplate, promptValues, variablesIn } from './prompts';
import { FADE_DAYS, isFaded, isWaiting, lastActivity } from './review';
import { STARTER_SCHEMA } from './starter';
import type {
  Comment,
  DefinedSchema,
  Discussion,
  DiscussionState,
  Schema,
  Suggestion,
} from './types';

const MAX_DISCUSSIONS = 20;
const MAX_NEW_BLOCKS = 20;

const dayOf = (at: string): string => at.slice(0, 10);

/** Describes each prompt: its name, its description, the variables it uses, and its template in
 *  full, indented. */
const describePrompts = (schema: Schema): readonly string[] =>
  schema.prompts.flatMap((prompt) => [
    `${prompt.name}: ${prompt.description} Variables: ${[...new Set(variablesIn(prompt.template))].join(', ') || 'none'}.`,
    '  Template:',
    ...prompt.template.split('\n').map((line) => `    ${line}`),
  ]);

/** Says whether the person has yet to choose a schema, for the list of other schemas. */
const describeWaiting = (state: DiscussionState, schema: DefinedSchema): string =>
  proposedSchema(state)?.id === schema.id ? ' Waiting for the person to choose it.' : '';

const describeOtherSchemas = (state: DiscussionState, inUse: Schema): readonly string[] => {
  const others = [
    ...(inUse.id === STARTER_SCHEMA.id ? [] : [`${STARTER_SCHEMA.id}: the starter schema.`]),
    ...Object.values(state.schemas).flatMap((schema) =>
      schema.id === inUse.id || schema.withdrawn !== undefined
        ? []
        : [
            `${schema.id}, from ${schema.parent ?? 'nothing'}, defined by ${schema.by} on ${dayOf(schema.at)}: ${schema.note}${describeWaiting(state, schema)}`,
          ],
    ),
  ];
  return others.length === 0 ? ['(none)'] : others;
};

/** Renders the schema in use, in full, and lists the others. */
export const renderSchema = (state: DiscussionState): string => {
  const schema = schemaInUse(state);
  return [
    `Schema in use: ${schema.id}${schema.parent === null ? '' : `, from ${schema.parent}`}`,
    schema.note,
    '',
    '# Tags',
    describeTags(schema),
    '',
    '# Prompts',
    ...describePrompts(schema),
    '',
    '# Other schemas',
    ...describeOtherSchemas(state, schema),
  ].join('\n');
};

/** True when the person revised a part after the last comment by an agent. */
const hasRevisionToAnswer = (discussion: Discussion): boolean => {
  const agentLast = discussion.comments.findLast(({ by }) => !by.startsWith('author:'))?.at ?? '';
  return discussion.decisions.some(({ kind, at }) => kind === 'revised' && at > agentLast);
};

/** A reply or a revision from the person comes first: an agent answers it even while a suggestion is
 *  open. */
const statusOf = (discussion: Discussion, now: string): string => {
  const last = discussion.comments.at(-1);
  const personSpokeLast =
    last?.by.startsWith('author:') === true && last === lastActivity(discussion);
  if (isFaded(discussion, now)) return 'faded';
  if (personSpokeLast) return 'the person replied';
  if (hasRevisionToAnswer(discussion)) return 'the person revised a part';
  return isWaiting(discussion, now) ? 'waiting on the person' : 'the person decided';
};

/** Returns the names of a suggestion's fields that have no value yet. */
const emptyFields = (schema: Schema | undefined, suggestion: Suggestion): readonly string[] =>
  (schema?.tags.find((tag) => tag.name === suggestion.tag)?.fields ?? []).flatMap(({ name }) =>
    suggestion.values[name] === undefined ? [name] : [],
  );

/** Adds a part's suggestion id, its decision and its empty fields to its line in a packet. */
const partNote =
  (discussion: Discussion, schema: Schema | undefined) =>
  ({ suggestion }: Part): string => {
    const decision = latestDecision(discussion, suggestion.id);
    const words = decision?.words === undefined ? '' : `: "${decision.words}"`;
    const outcome =
      decision === undefined
        ? 'no decision yet'
        : `${decision.kind} on ${dayOf(decision.at)}${words}`;
    const empty = emptyFields(schema, suggestion);
    const missing = empty.length === 0 ? '' : ` · no value yet: ${empty.join(', ')}`;
    return ` · suggestion ${suggestion.id} for ${suggestion.block} · ${outcome}${missing}`;
  };

/** A comment on one line. A packet follows with its drawing (packet.ts), indented. */
const formatComment =
  (discussion: Discussion, schema: Schema | undefined, known: readonly KnownName[]) =>
  (comment: Comment): readonly string[] => {
    const said = `- ${comment.by}, ${dayOf(comment.at)}`;
    if (comment.suggestions.length === 0) return [`${said}: ${comment.text}`];
    const question = comment.text.trim() === '' ? 'no question' : comment.text;
    const drawing = drawPacket(discussion.anchors, schema, comment, known);
    const number = `${String(discussion.number)}.${String(packetsOf(discussion).indexOf(comment) + 1)}`;
    return [
      `${said}, packet ${number}: ${question}`,
      ...renderPacket(drawing, partNote(discussion, schema)).map((line) => `  ${line}`),
    ];
  };

const formatDiscussion = (
  state: DiscussionState,
  known: readonly KnownName[],
  discussion: Discussion,
  now: string,
): readonly string[] => [
  `## Discussion ${String(discussion.number)} · id ${discussion.id} · schema ${discussion.schema} · ${statusOf(discussion, now)}`,
  ...discussion.anchors.map((anchor) => `About ${anchor.block}: "${anchor.quote}"`),
  ...discussion.comments.flatMap(
    formatComment(discussion, findSchema(state, discussion.schema), known),
  ),
];

/** Renders the discussions with something said in the last fourteen days, or all of them, newest
 *  first. `known` holds the names a packet can link to that the person already has. */
export const renderDiscussions = (
  state: DiscussionState,
  known: readonly KnownName[],
  now: string,
  all: boolean,
): string => {
  const recentSince = new Date(Date.parse(now) - FADE_DAYS * 86_400_000).toISOString();
  const recent = Object.values(state.discussions)
    .filter((discussion) => all || lastActivity(discussion).at >= recentSince)
    .toSorted((a, b) => lastActivity(b).at.localeCompare(lastActivity(a).at))
    .slice(0, MAX_DISCUSSIONS);
  if (recent.length === 0)
    return all
      ? 'There are no discussions yet.'
      : 'No discussion has had anything said in it in the last fourteen days.';
  return recent
    .flatMap((discussion) => ['', ...formatDiscussion(state, known, discussion, now)])
    .join('\n')
    .trim();
};

/** Renders the blocks the person wrote that no discussion is about yet, newest first. */
export const renderNewBlocks = (
  document: unknown,
  provenance: Provenance,
  state: DiscussionState,
): string => {
  const discussedIds = discussedBlocks(state);
  const lines = everyBlock(parseDocument(document))
    .flatMap(({ block, place }) => {
      const authorship = provenance.get(block.id);
      const text = plainText(block).trim();
      // A line that opens a source isn't the person's writing; the source's own blocks are. A placed
      // point and a reference came from a discussion already.
      const isNew =
        authorship?.firstBy.startsWith('author:') === true &&
        !discussedIds.has(block.id) &&
        block.type !== 'source' &&
        block.type !== REFERENCE_LINE &&
        block.point === undefined;
      return isNew && text !== '' ? [{ id: block.id, place, text, first: authorship.first }] : [];
    })
    .toSorted((a, b) => b.first.localeCompare(a.first))
    .slice(0, MAX_NEW_BLOCKS)
    .map(({ id, place, text, first }) => `${id} · ${place} · ${dayOf(first)}: ${text}`);
  return lines.length === 0
    ? 'Every block the person wrote has a discussion.'
    : ['Blocks the person wrote that no discussion is about yet, newest first:', ...lines].join(
        '\n',
      );
};

export interface PromptRequest {
  readonly prompt: string;
  readonly block: string;
  /** The schema whose prompt to fill. Default: the schema in use. */
  readonly schema?: string | undefined;
}

/** Fills one of a schema's prompts for one block. */
export const renderPrompt = (
  document: unknown,
  state: DiscussionState,
  request: PromptRequest,
): string => {
  const schema =
    request.schema === undefined
      ? schemaInUse(state)
      : (findSchema(state, request.schema) ?? fail(`No schema has id ${request.schema}.`));
  const prompt =
    schema.prompts.find((one) => one.name === request.prompt) ??
    fail(
      `Schema ${schema.id} has no prompt ${request.prompt}. Its prompts: ${schema.prompts.map((one) => one.name).join(', ') || 'none'}.`,
    );
  return fillTemplate(prompt.template, promptValues(document, state, schema, request.block));
};
