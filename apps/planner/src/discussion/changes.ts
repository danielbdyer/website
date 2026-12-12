// Turns what an agent asks for over MCP into checked discussion events, and renders the views it reads
// (EPIC.md Phase 4). Each change is one event, except a tree, which is one event for each of its
// packets. The Worker's PlannerRoom calls these with its current projection and appends the events. Deciding and choosing a schema are not here: only the person does those, in the planner.
// Pure.

import type { Provenance } from '../fabric/provenance';
import {
  discussionCommentedEvent,
  discussionOpenedEvent,
  schemaDefinedEvent,
  schemaWithdrawnEvent,
  type Attribution,
  type NewEvent,
} from '../log/events';
import {
  checkSchema,
  discussionComment,
  discussionOpening,
  fail,
  schemaToReadWith,
  type CommentInput,
  type DiscussionInput,
} from './check';
import {
  renderDiscussions,
  renderNewBlocks,
  renderPrompt,
  renderSchema,
  type PromptRequest,
} from './read';
import {
  findDiscussion,
  findSchema,
  packetsOf,
  schemaInUse,
  withDiscussionEvents,
  withdrawRefusal,
} from './fold';
import { additionsOf, addToSchema, proposalReason } from './growth';
import { linkablesOf, newLinkables } from './links';
import { drawPacket, goalNames, knownNames, renderPacket } from './packet';
import { renderQuery, type QueryRequest } from './query';
import { renderRelatedView, type RelatedRequest } from './related';
import { renderTrees, treeComments, type PointInput } from './tree';
import type {
  Anchor,
  Discussion,
  DiscussionState,
  NewComment,
  Removals,
  Schema,
  SchemaAdditions,
} from './types';

/** A tree an agent proposes: its top points, each with the points under it. */
export interface TreeInput {
  /** The discussion it goes in, by number or id. Default: a new discussion. */
  readonly discussion?: string | undefined;
  /** For a new discussion, the schema to read with. Default: the schema in use. */
  readonly schema?: string | undefined;
  readonly points: readonly PointInput[];
}

export type DiscussionChange =
  | { readonly kind: 'open-discussion'; readonly input: DiscussionInput }
  | { readonly kind: 'add-comment'; readonly discussion: string; readonly input: CommentInput }
  | { readonly kind: 'propose-tree'; readonly input: TreeInput }
  | {
      readonly kind: 'define-schema';
      readonly schema: Schema;
      readonly removes?: Removals | undefined;
    }
  | {
      readonly kind: 'add-to-schema';
      /** The schema to add to. Default: the schema in use. */
      readonly parent?: string | undefined;
      readonly additions: SchemaAdditions;
    }
  | { readonly kind: 'withdraw-schema'; readonly schema: string };

export type DiscussionView =
  | { readonly kind: 'schema' }
  | { readonly kind: 'discussions'; readonly all: boolean }
  | { readonly kind: 'new-blocks' }
  | { readonly kind: 'prompt'; readonly request: PromptRequest }
  | { readonly kind: 'related'; readonly request: RelatedRequest }
  | { readonly kind: 'trees' }
  | { readonly kind: 'query'; readonly request: QueryRequest };

export interface ChangeResult {
  /** In the order they are appended. */
  readonly events: readonly NewEvent[];
  /** What was written, with the new ids, for the agent. */
  readonly summary: string;
}

/** Says whether a new schema is in use now, as an addition to the one in use, or waits for the
 *  person (INV-PLN-019). */
const describeUse = (inUse: Schema, schema: Schema): string => {
  const why = proposalReason(inUse, schema);
  if (why === undefined)
    return `It only adds to ${inUse.id}, the schema in use, so it is in use now. It adds: ${additionsOf(inUse, schema).join(', ')}.`;
  return `It is a proposal, since ${why}. It is used once the person chooses it in the planner. To add to ${inUse.id} without waiting, call add_to_schema with only what is new. To take this proposal back, call withdraw_schema.`;
};

const describeSuggestionIds = (comment: NewComment): string =>
  comment.suggestions.length === 0
    ? ''
    : ` Suggestions: ${comment.suggestions.map((one) => `${one.id} (${one.tag ?? 'point'} for ${one.block})`).join(', ')}.`;

/** Draws a packet as the person will see it, so the agent can check what it sent (EPIC.md Phase 4,
 *  "Packets"). A comment with no suggestions draws nothing. */
const previewOf = (
  document: unknown,
  state: DiscussionState,
  discussion: { readonly schema: string; readonly anchors: readonly Anchor[] },
  comment: NewComment,
): string => {
  if (comment.suggestions.length === 0) return '';
  const known = knownNames(state, goalNames(document));
  const drawing = drawPacket(
    discussion.anchors,
    findSchema(state, discussion.schema),
    comment,
    known,
  );
  const question = drawing.question === '' ? [] : [`Question: ${drawing.question}`];
  return ['', '', 'As the person will see it:', ...renderPacket(drawing), ...question].join('\n');
};

interface TreeWriting {
  readonly state: DiscussionState;
  readonly events: readonly NewEvent[];
  /** The id of the discussion the tree goes in, once it has one. */
  readonly discussion: string | undefined;
  readonly previews: readonly string[];
}

/** Returns the event that writes one packet of a tree: the opening of a new discussion, or a comment
 *  in the discussion the tree goes in. */
const packetEvent = (
  document: unknown,
  state: DiscussionState,
  discussion: string | undefined,
  schema: string,
  comment: CommentInput,
  who: Attribution,
  at: string,
  newId: () => string,
): NewEvent => {
  if (discussion === undefined) {
    const blocks = comment.suggestions.map(({ block }) => block);
    const opening = discussionOpening(document, state, { ...comment, blocks, schema }, newId);
    return discussionOpenedEvent(who, at, opening);
  }
  const writing = discussionComment(document, state, discussion, comment, newId);
  return discussionCommentedEvent(who, at, writing.discussion.id, writing.comment, writing.anchors);
};

/** Draws a discussion's last packet as the person will see it, with its number. */
const lastPacketPreview = (
  document: unknown,
  state: DiscussionState,
  id: string,
): readonly string[] => {
  const discussion = state.discussions[id];
  const packets = discussion === undefined ? [] : packetsOf(discussion);
  const packet = packets.at(-1);
  if (discussion === undefined || packet === undefined) return [];
  const known = knownNames(state, goalNames(document));
  const drawing = drawPacket(
    discussion.anchors,
    findSchema(state, discussion.schema),
    packet,
    known,
  );
  return [
    '',
    `Packet ${String(discussion.number)}.${String(packets.length)}:`,
    ...renderPacket(drawing),
  ];
};

/** Returns the schema a tree is read with: its discussion's, or the one asked for, or the schema in
 *  use. */
const treeSchema = (
  state: DiscussionState,
  input: TreeInput,
  existing: Discussion | undefined,
): Schema => {
  if (existing === undefined) return schemaToReadWith(state, input.schema);
  return findSchema(state, existing.schema) ?? fail(`No schema has id ${existing.schema}.`);
};

/** Returns a count and its word, such as 1 packet or 3 packets. */
const countOf = (count: number, word: string): string =>
  `${String(count)} ${word}${count === 1 ? '' : 's'}`;
/** Gives each point of a tree its id before any packet is written, and gives every packet the
 *  tree's new points, so a link can name a point in another packet of the tree. */
const withTreeLinks = (
  document: unknown,
  state: DiscussionState,
  schema: Schema,
  comments: readonly CommentInput[],
  newId: () => string,
): readonly CommentInput[] => {
  const withIds = comments.map((comment) => ({
    ...comment,
    suggestions: comment.suggestions.map((point) => ({ ...point, id: point.id ?? newId() })),
  }));
  const linkables = newLinkables(
    schema,
    withIds.flatMap(({ suggestions }) => suggestions),
    linkablesOf(state, goalNames(document)),
  );
  return withIds.map((comment) => ({ ...comment, linkables }));
};

/** Writes a tree as one comment for each packet, in a discussion that exists or in a new one. Each
 *  packet is checked against the discussions as the packets before it leave them. */
const proposeTree = (
  document: unknown,
  state: DiscussionState,
  input: TreeInput,
  who: Attribution,
  at: string,
  newId: () => string,
): ChangeResult => {
  const existing =
    input.discussion === undefined
      ? undefined
      : (findDiscussion(state, input.discussion) ??
        fail(
          `No discussion has number or id ${input.discussion}. Read the discussions for their numbers.`,
        ));
  const schema = treeSchema(state, input, existing);
  const comments = withTreeLinks(
    document,
    state,
    schema,
    treeComments(document, schema, existing?.anchors ?? [], input.points),
    newId,
  );
  const written = comments.reduce<TreeWriting>(
    (done, comment) => {
      const event = packetEvent(
        document,
        done.state,
        done.discussion,
        schema.id,
        comment,
        who,
        at,
        newId,
      );
      const next = withDiscussionEvents(done.state, [event]);
      const id =
        done.discussion ?? (event.kind === 'discussion.opened' ? event.payload.discussion : '');
      return {
        state: next,
        events: [...done.events, event],
        discussion: id,
        previews: [...done.previews, ...lastPacketPreview(document, next, id)],
      };
    },
    { state, events: [], discussion: existing?.id, previews: [] },
  );
  const id = written.discussion ?? '';
  const number = String(written.state.discussions[id]?.number ?? '');
  const points = comments.reduce((sum, { suggestions }) => sum + suggestions.length, 0);
  const where =
    existing === undefined
      ? `Opened discussion ${number} (id ${id})`
      : `Added to discussion ${number}`;
  return {
    events: written.events,
    summary: `${where} with a tree of ${countOf(points, 'point')} in ${countOf(comments.length, 'packet')}. The person can answer them in any order.${written.previews.join('\n')}`,
  };
};

/** Checks a change against the projection and returns the events that record it. */
export const applyDiscussionChange = (
  document: unknown,
  state: DiscussionState,
  change: DiscussionChange,
  who: Attribution,
  at: string,
  newId: () => string,
): ChangeResult => {
  switch (change.kind) {
    case 'open-discussion': {
      const opening = discussionOpening(document, state, change.input, newId);
      const blocks = opening.anchors.map((anchor) => anchor.block).join(', ');
      const number = Object.keys(state.discussions).length + 1;
      return {
        events: [discussionOpenedEvent(who, at, opening)],
        summary: `Opened discussion ${String(number)} (id ${opening.discussion}) about ${blocks}, with schema ${opening.schema}.${describeSuggestionIds(opening.comment)}${previewOf(document, state, opening, opening.comment)}`,
      };
    }
    case 'add-comment': {
      const { discussion, comment, anchors } = discussionComment(
        document,
        state,
        change.discussion,
        change.input,
        newId,
      );
      const brought =
        anchors.length === 0
          ? ''
          : ` It brings ${anchors.map(({ block }) => block).join(', ')} into the discussion.`;
      const preview = previewOf(
        document,
        state,
        { schema: discussion.schema, anchors: [...discussion.anchors, ...anchors] },
        comment,
      );
      return {
        events: [discussionCommentedEvent(who, at, discussion.id, comment, anchors)],
        summary: `Added comment ${comment.id} to discussion ${String(discussion.number)}.${brought}${describeSuggestionIds(comment)}${preview}`,
      };
    }
    case 'propose-tree': {
      return proposeTree(document, state, change.input, who, at, newId);
    }
    case 'define-schema': {
      const schema = checkSchema(state, change.schema, change.removes);
      return {
        events: [schemaDefinedEvent(who, at, schema)],
        summary: `Defined schema ${schema.id}. ${describeUse(schemaInUse(state), schema)}`,
      };
    }
    case 'add-to-schema': {
      const base =
        change.parent === undefined
          ? schemaInUse(state)
          : (findSchema(state, change.parent) ?? fail(`No schema has id ${change.parent}.`));
      const schema = checkSchema(state, addToSchema(base, change.additions));
      return {
        events: [schemaDefinedEvent(who, at, schema)],
        summary: `Defined schema ${schema.id}, ${base.id} with what you added. ${describeUse(schemaInUse(state), schema)}`,
      };
    }
    case 'withdraw-schema': {
      const refusal = withdrawRefusal(state, change.schema, who.actor);
      if (refusal !== undefined) fail(`${refusal} It can't be withdrawn.`);
      return {
        events: [schemaWithdrawnEvent(who, at, change.schema)],
        summary: `Withdrew schema ${change.schema}. It is no longer shown to the person.`,
      };
    }
  }
};

/** Renders a view of the schemas and discussions. `provenance` is read only for the new blocks. */
export const renderDiscussionView = (
  document: unknown,
  state: DiscussionState,
  provenance: () => Provenance,
  view: DiscussionView,
  now: string,
): string => {
  switch (view.kind) {
    case 'schema': {
      return renderSchema(state);
    }
    case 'discussions': {
      return renderDiscussions(state, knownNames(state, goalNames(document)), now, view.all);
    }
    case 'new-blocks': {
      return renderNewBlocks(document, provenance(), state);
    }
    case 'prompt': {
      return renderPrompt(document, state, view.request);
    }
    case 'related': {
      return renderRelatedView(document, state, view.request);
    }
    case 'trees': {
      return renderTrees(state);
    }
    case 'query': {
      return renderQuery(document, state, view.request);
    }
  }
};
