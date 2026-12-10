// Turns what an agent asks for over MCP into one checked discussion event, and renders the views it
// reads (EPIC.md Phase 4). The Worker's PlannerRoom calls these with its current projection and appends
// the event. Deciding and choosing a schema are not here: only the person does those, in the planner.
// Pure.

import type { Provenance } from '../fabric/provenance';
import {
  discussionCommentedEvent,
  discussionOpenedEvent,
  schemaDefinedEvent,
  type Attribution,
  type NewEvent,
} from '../log/events';
import {
  checkSchema,
  discussionComment,
  discussionOpening,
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
import { findSchema, schemaInUse } from './fold';
import { additionsOf, proposalReason } from './growth';
import { drawPacket, goalNames, knownNames, renderPacket } from './packet';
import { renderRelatedView, type RelatedRequest } from './related';
import type { Anchor, DiscussionState, NewComment, Schema } from './types';

export type DiscussionChange =
  | { readonly kind: 'open-discussion'; readonly input: DiscussionInput }
  | { readonly kind: 'add-comment'; readonly discussion: string; readonly input: CommentInput }
  | { readonly kind: 'define-schema'; readonly schema: Schema };

export type DiscussionView =
  | { readonly kind: 'schema' }
  | { readonly kind: 'discussions'; readonly all: boolean }
  | { readonly kind: 'new-blocks' }
  | { readonly kind: 'prompt'; readonly request: PromptRequest }
  | { readonly kind: 'related'; readonly request: RelatedRequest };

export interface ChangeResult {
  readonly event: NewEvent;
  /** What was written, with the new ids, for the agent. */
  readonly summary: string;
}

/** Says whether a new schema is in use now, as an addition to the one in use, or waits for the
 *  person (INV-PLN-019). */
const describeUse = (inUse: Schema, schema: Schema): string => {
  const why = proposalReason(inUse, schema);
  if (why === undefined)
    return `It only adds to ${inUse.id}, the schema in use, so it is in use now. It adds: ${additionsOf(inUse, schema).join(', ')}.`;
  return `It is a proposal, since ${why}. It is used once the person chooses it in the planner. To add without waiting, keep every tag, field and prompt of ${inUse.id} as it is and name it as the parent.`;
};

const describeSuggestionIds = (comment: NewComment): string =>
  comment.suggestions.length === 0
    ? ''
    : ` Suggestions: ${comment.suggestions.map((one) => `${one.id} (${one.tag} for ${one.block})`).join(', ')}.`;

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

/** Checks a change against the projection and returns the event that records it. */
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
        event: discussionOpenedEvent(who, at, opening),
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
        event: discussionCommentedEvent(who, at, discussion.id, comment, anchors),
        summary: `Added comment ${comment.id} to discussion ${String(discussion.number)}.${brought}${describeSuggestionIds(comment)}${preview}`,
      };
    }
    case 'define-schema': {
      const schema = checkSchema(state, change.schema);
      return {
        event: schemaDefinedEvent(who, at, schema),
        summary: `Defined schema ${schema.id}. ${describeUse(schemaInUse(state), schema)}`,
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
  }
};
