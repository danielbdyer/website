// Folds the discussion events of the planner's log into the schemas and discussions they describe
// (EPIC.md Phase 4). The fold checks references only: an event naming a schema, discussion or
// suggestion that does not exist changes nothing. Suggestions are checked against their schema before
// they are written (check.ts). Pure.

import type { NewEvent } from '../log/events';
import { addsOnly } from './growth';
import { STARTER_SCHEMA } from './starter';
import type {
  Activity,
  Anchor,
  Comment,
  Decision,
  DefinedSchema,
  Discussion,
  DiscussionState,
  Schema,
  Suggestion,
} from './types';

export const DISCUSSION_EVENT_KINDS = [
  'schema.defined',
  'schema.chosen',
  'schema.withdrawn',
  'discussion.opened',
  'discussion.commented',
  'discussion.decided',
] as const;
export type DiscussionEventKind = (typeof DISCUSSION_EVENT_KINDS)[number];
/** A discussion event, with or without its step in the log. */
export type DiscussionEvent = Extract<NewEvent, { readonly kind: DiscussionEventKind }>;

export const isDiscussionEvent = (event: NewEvent): event is DiscussionEvent =>
  (DISCUSSION_EVENT_KINDS as readonly string[]).includes(event.kind);

export const EMPTY_DISCUSSIONS: DiscussionState = { schemas: {}, inUse: null, discussions: {} };

/** Returns the schema with `id`: one defined in the log, or the starter schema. */
export const findSchema = (state: DiscussionState, id: string): Schema | undefined =>
  state.schemas[id] ?? (id === STARTER_SCHEMA.id ? STARTER_SCHEMA : undefined);

/** Returns the schema the person chose last, or an addition to it defined since, or the starter
 *  schema. */
export const schemaInUse = (state: DiscussionState): Schema =>
  (state.inUse === null ? undefined : findSchema(state, state.inUse)) ?? STARTER_SCHEMA;

/** Returns the newest schema defined since the one in use, if any: a schema the person has not yet
 *  chosen or passed over, and that nobody withdrew. */
export const proposedSchema = (state: DiscussionState): DefinedSchema | undefined => {
  const inUse = state.inUse === null ? undefined : state.schemas[state.inUse];
  return Object.values(state.schemas)
    .filter(
      (schema) =>
        schema.id !== inUse?.id && schema.at > (inUse?.at ?? '') && schema.withdrawn === undefined,
    )
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .at(-1);
};

export const suggestionsOf = (discussion: Discussion): readonly Suggestion[] =>
  discussion.comments.flatMap((comment) => comment.suggestions);

/** Returns a discussion's packets, its comments that carry suggestions, in order. Packet 1 is the
 *  first. */
export const packetsOf = (discussion: Discussion): readonly Comment[] =>
  discussion.comments.filter((comment) => comment.suggestions.length > 0);

/** Returns the discussion a reference names: its number, such as 7, or its id. */
export const findDiscussion = (
  state: DiscussionState,
  reference: string,
): Discussion | undefined =>
  /^\d+$/u.test(reference)
    ? Object.values(state.discussions).find(({ number }) => number === Number(reference))
    : state.discussions[reference];

/** Returns the decision that counts on a suggestion: the latest one. */
export const latestDecision = (discussion: Discussion, suggestion: string): Decision | undefined =>
  discussion.decisions.findLast((decision) => decision.suggestion === suggestion);

export interface DecidedSuggestion {
  readonly decision: Decision;
  readonly suggestion: Suggestion;
  /** The text of the block the suggestion is for. */
  readonly quote: string;
  /** The id of the schema its discussion reads with. */
  readonly schema: string;
}

const decidedSuggestions = (discussion: Discussion): readonly DecidedSuggestion[] =>
  suggestionsOf(discussion).flatMap((suggestion) => {
    const decision = latestDecision(discussion, suggestion.id);
    const quote =
      discussion.anchors.find((anchor) => anchor.block === suggestion.block)?.quote ?? '';
    return decision === undefined
      ? []
      : [{ decision, suggestion, quote, schema: discussion.schema }];
  });

/** Returns the decision that counts on every decided suggestion under a schema, oldest first. */
export const latestDecisions = (
  state: DiscussionState,
  schema: string,
): readonly DecidedSuggestion[] =>
  Object.values(state.discussions)
    .filter((discussion) => discussion.schema === schema)
    .flatMap(decidedSuggestions)
    .toSorted((a, b) => a.decision.at.localeCompare(b.decision.at));

/** Returns every suggestion the person accepted, under any schema, with its decision and the text of
 *  its block. */
export const acceptedSuggestions = (state: DiscussionState): readonly DecidedSuggestion[] =>
  Object.values(state.discussions)
    .flatMap(decidedSuggestions)
    .filter(({ decision }) => decision.kind === 'accepted');

/** Returns the ids of every block a discussion is about. */
export const discussedBlocks = (state: DiscussionState): ReadonlySet<string> =>
  new Set(
    Object.values(state.discussions).flatMap((discussion) =>
      discussion.anchors.map((anchor) => anchor.block),
    ),
  );

/** Returns why `actor` can't withdraw a schema, or undefined when it can. The person can withdraw a
 *  proposal, and an agent one it defined. A schema in use, or one a discussion reads with or another
 *  schema came from, can't be withdrawn (INV-PLN-023). */
export const withdrawRefusal = (
  state: DiscussionState,
  id: string,
  actor: string,
): string | undefined => {
  const schema = state.schemas[id];
  if (schema === undefined)
    return findSchema(state, id) === undefined
      ? `No schema has id ${id}.`
      : `${id} is the starter schema.`;
  if (schema.withdrawn !== undefined) return `Schema ${id} was withdrawn already.`;
  if (schemaInUse(state).id === id) return `Schema ${id} is the schema in use.`;
  if (!actor.startsWith('author:') && schema.by !== actor)
    return `Schema ${id} was defined by ${schema.by}. Only it or the person can withdraw it.`;
  const reading = Object.values(state.discussions).find((one) => one.schema === id);
  if (reading !== undefined) return `Discussion ${String(reading.number)} reads with schema ${id}.`;
  const child = Object.values(state.schemas).find(
    (one) => one.parent === id && one.withdrawn === undefined,
  );
  return child === undefined ? undefined : `Schema ${child.id} came from schema ${id}.`;
};

const activityOf = (event: DiscussionEvent): Activity => ({ by: event.actor, at: event.at });

const updateDiscussion = (
  state: DiscussionState,
  id: string,
  update: (discussion: Discussion) => Discussion,
): DiscussionState => {
  const current = state.discussions[id];
  return current === undefined
    ? state
    : { ...state, discussions: { ...state.discussions, [id]: update(current) } };
};

/** Adds the blocks a comment brought in that the discussion was not about yet. */
const addAnchors = (discussion: Discussion, anchors: readonly Anchor[]): Discussion => {
  const known = new Set(discussion.anchors.map(({ block }) => block));
  const added = anchors.filter(({ block }) => !known.has(block));
  return added.length === 0
    ? discussion
    : { ...discussion, anchors: [...discussion.anchors, ...added] };
};

const addDecision = (discussion: Discussion, decision: Decision): Discussion =>
  suggestionsOf(discussion).some((suggestion) => suggestion.id === decision.suggestion)
    ? { ...discussion, decisions: [...discussion.decisions, decision] }
    : discussion;

/** Applies one discussion event. */
export const foldDiscussion = (state: DiscussionState, event: DiscussionEvent): DiscussionState => {
  switch (event.kind) {
    case 'schema.defined': {
      const { schema } = event.payload;
      if (findSchema(state, schema.id) !== undefined) return state;
      // An addition to the schema in use is in use from its definition (INV-PLN-019).
      const inUse = addsOnly(schemaInUse(state), schema) ? schema.id : state.inUse;
      return {
        ...state,
        schemas: { ...state.schemas, [schema.id]: { ...schema, ...activityOf(event) } },
        inUse,
      };
    }
    case 'schema.chosen': {
      const id = event.payload.schema;
      const isWithdrawn = state.schemas[id]?.withdrawn !== undefined;
      return findSchema(state, id) === undefined || isWithdrawn ? state : { ...state, inUse: id };
    }
    case 'schema.withdrawn': {
      const id = event.payload.schema;
      const schema = state.schemas[id];
      if (schema === undefined || withdrawRefusal(state, id, event.actor) !== undefined)
        return state;
      return {
        ...state,
        schemas: { ...state.schemas, [id]: { ...schema, withdrawn: activityOf(event) } },
      };
    }
    case 'discussion.opened': {
      const { discussion: id, schema, anchors, comment } = event.payload;
      if (state.discussions[id] !== undefined) return state;
      // A discussion's number is fixed when it opens (INV-PLN-020).
      const discussion = {
        id,
        number: Object.keys(state.discussions).length + 1,
        schema,
        anchors,
        comments: [{ ...comment, ...activityOf(event) }],
        decisions: [],
      };
      return { ...state, discussions: { ...state.discussions, [id]: discussion } };
    }
    case 'discussion.commented': {
      const comment = { ...event.payload.comment, ...activityOf(event) };
      return updateDiscussion(state, event.payload.discussion, (discussion) => ({
        ...addAnchors(discussion, event.payload.anchors ?? []),
        comments: [...discussion.comments, comment],
      }));
    }
    case 'discussion.decided': {
      const { suggestion, decision: kind, words } = event.payload;
      return updateDiscussion(state, event.payload.discussion, (discussion) =>
        addDecision(discussion, { suggestion, kind, words, ...activityOf(event) }),
      );
    }
  }
};

/** Applies the discussion events among new events, in order. */
export const withDiscussionEvents = (
  state: DiscussionState,
  events: readonly NewEvent[],
): DiscussionState => events.filter(isDiscussionEvent).reduce(foldDiscussion, state);
