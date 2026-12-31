// The planner's events, in the fabric's envelope (DECISIONS.md D-007). The planner uses the fabric's
// envelope, its actor format and its rule that an agent event has a `because`, and keeps its own
// event kinds and its own store.

import { eventEnvelope, isAgent } from '@dbd/fabric/schema';
import { z } from 'zod';
import {
  anchorShape,
  DECISION_KINDS,
  newCommentShape,
  schemaShape,
  type Anchor,
  type DecisionKind,
  type NewComment,
  type Schema,
} from '../discussion/types';
import { openingShape, retrievalShape, type Opening, type Retrieval } from '../retrieval/types';
import type { Op } from './ops';

/** The space every planner event belongs to: the person who writes the planner. */
export const SPACE = 'danny';
/** The actor for the person's own edits (typing, clicking, dragging). */
export const AUTHOR = `author:${SPACE}`;

const segment = z.union([z.string(), z.object({ id: z.string() })]);
const path = z.array(segment).readonly();

const opSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('set'), path, value: z.unknown() }),
  z.object({ op: z.literal('unset'), path }),
  z.object({
    op: z.literal('insert'),
    path,
    id: z.string(),
    after: z.string().nullable(),
    value: z.unknown(),
  }),
  z.object({ op: z.literal('remove'), path, id: z.string() }),
  z.object({ op: z.literal('move'), path, id: z.string(), after: z.string().nullable() }),
]);

/** The steps of the earlier typing this event covers, when a run of typing was combined into it before
 *  it was shared (src/sync/typing.ts). */
const covers = z.array(z.number().int().positive()).readonly().optional();

const plannerUnion = z.discriminatedUnion('kind', [
  /** The whole document, as the log's first event or as an imported planner. */
  eventEnvelope.extend({
    kind: z.literal('planner.seeded'),
    payload: z.object({ document: z.record(z.string(), z.unknown()) }),
  }),
  /** One change to the document, as a list of ops (ops.ts). */
  eventEnvelope.extend({
    kind: z.literal('planner.changed'),
    covers,
    payload: z.object({ ops: z.array(opSchema).readonly() }),
  }),
  /** A draft's text, saved so it is not lost before Enter is pressed. */
  eventEnvelope.extend({
    kind: z.literal('planner.drafted'),
    covers,
    payload: z.object({ place: z.string(), text: z.string() }),
  }),
  /** A schema that agents read the planner with (src/discussion). */
  eventEnvelope.extend({
    kind: z.literal('schema.defined'),
    payload: z.object({ schema: schemaShape }),
  }),
  /** The schema in use, chosen by the person. */
  eventEnvelope.extend({
    kind: z.literal('schema.chosen'),
    payload: z.object({ schema: z.string().min(1) }),
  }),
  /** A proposal taken back by the agent that defined it, or set aside by the person. */
  eventEnvelope.extend({
    kind: z.literal('schema.withdrawn'),
    payload: z.object({ schema: z.string().min(1) }),
  }),
  /** A discussion about one or more blocks, with its first comment. */
  eventEnvelope.extend({
    kind: z.literal('discussion.opened'),
    payload: z.object({
      discussion: z.string().min(1),
      schema: z.string().min(1),
      anchors: z.array(anchorShape).min(1).readonly(),
      comment: newCommentShape,
    }),
  }),
  /** A comment in a discussion. */
  eventEnvelope.extend({
    kind: z.literal('discussion.commented'),
    payload: z.object({
      discussion: z.string().min(1),
      comment: newCommentShape,
      /** Blocks the comment's suggestions cite that the discussion was not about yet. */
      anchors: z.array(anchorShape).readonly().optional(),
    }),
  }),
  /** The person's decision on one suggestion in a discussion. */
  eventEnvelope.extend({
    kind: z.literal('discussion.decided'),
    payload: z
      .object({
        discussion: z.string().min(1),
        suggestion: z.string().min(1),
        decision: z.enum(DECISION_KINDS),
        /** For a revision, the person's words for what they mean. A revision needs them. */
        words: z.string().min(1).optional(),
      })
      .refine(({ decision, words }) => decision !== 'revised' || words !== undefined, {
        message: 'A revision carries the person’s words.',
      }),
  }),
  /** What search or the review panel showed the person from memory (src/retrieval). */
  eventEnvelope.extend({ kind: z.literal('retrieval.surfaced'), payload: retrievalShape }),
  /** The person opening a page, an archived week, or a result from search. */
  eventEnvelope.extend({ kind: z.literal('planner.opened'), payload: openingShape }),
]);

/** Event kinds only the person may write, with the invariant that says so. */
const PERSON_ONLY: ReadonlyMap<string, string> = new Map([
  ['schema.chosen', 'INV-PLN-009'],
  ['discussion.decided', 'INV-PLN-009'],
  ['retrieval.surfaced', 'INV-PLN-015'],
  ['planner.opened', 'INV-PLN-015'],
]);

const isPerson = (actor: string): boolean => actor.startsWith('author:');

/** Schema for a planner event. An agent's event must have a `because` (INV-FAB-011). Only the person
 *  decides or chooses a schema (INV-PLN-009), and only the person's devices record what they showed
 *  and what was opened (INV-PLN-015). */
export const plannerEventSchema = plannerUnion.superRefine((event, ctx) => {
  if (isAgent(event.actor) && !event.because) {
    ctx.addIssue({
      code: 'custom',
      path: ['because'],
      message: `INV-FAB-011: an agent event must have a because; ${event.kind} by ${event.actor} has none`,
    });
  }
  const invariant = PERSON_ONLY.get(event.kind);
  if (invariant !== undefined && !isPerson(event.actor)) {
    ctx.addIssue({
      code: 'custom',
      path: ['actor'],
      message: `${invariant}: only the person writes ${event.kind}; this one is by ${event.actor}`,
    });
  }
});

export type PlannerEvent = z.infer<typeof plannerUnion>;
export type PlannerEventKind = PlannerEvent['kind'];

/** An event before the log assigns its step. */
export type NewEvent = PlannerEvent extends infer E
  ? E extends unknown
    ? Omit<E, 'step'>
    : never
  : never;

/** The actor, and an agent's reason, recorded on the events written while it acts. */
export interface Attribution {
  readonly actor: string;
  readonly because?: string;
}

export const authored: Attribution = { actor: AUTHOR };

const envelope = (who: Attribution, at: string) => ({
  at,
  space: SPACE,
  actor: who.actor,
  ...(who.because === undefined ? {} : { because: who.because }),
});

export const seededEvent = (
  who: Attribution,
  at: string,
  document: Record<string, unknown>,
): NewEvent => ({
  ...envelope(who, at),
  kind: 'planner.seeded',
  payload: { document },
});

export const changedEvent = (who: Attribution, at: string, ops: readonly Op[]): NewEvent => ({
  ...envelope(who, at),
  kind: 'planner.changed',
  payload: { ops },
});

export const draftedEvent = (
  who: Attribution,
  at: string,
  place: string,
  text: string,
): NewEvent => ({
  ...envelope(who, at),
  kind: 'planner.drafted',
  payload: { place, text },
});

export const schemaDefinedEvent = (who: Attribution, at: string, schema: Schema): NewEvent => ({
  ...envelope(who, at),
  kind: 'schema.defined',
  payload: { schema },
});

export const schemaChosenEvent = (who: Attribution, at: string, schema: string): NewEvent => ({
  ...envelope(who, at),
  kind: 'schema.chosen',
  payload: { schema },
});

export const schemaWithdrawnEvent = (who: Attribution, at: string, schema: string): NewEvent => ({
  ...envelope(who, at),
  kind: 'schema.withdrawn',
  payload: { schema },
});

export interface DiscussionOpening {
  readonly discussion: string;
  readonly schema: string;
  readonly anchors: readonly Anchor[];
  readonly comment: NewComment;
}

export const discussionOpenedEvent = (
  who: Attribution,
  at: string,
  payload: DiscussionOpening,
): NewEvent => ({ ...envelope(who, at), kind: 'discussion.opened', payload });

export const discussionCommentedEvent = (
  who: Attribution,
  at: string,
  discussion: string,
  comment: NewComment,
  anchors: readonly Anchor[] = [],
): NewEvent => ({
  ...envelope(who, at),
  kind: 'discussion.commented',
  payload: { discussion, comment, ...(anchors.length === 0 ? {} : { anchors }) },
});

export const discussionDecidedEvent = (
  who: Attribution,
  at: string,
  discussion: string,
  suggestion: string,
  decision: DecisionKind,
  words?: string,
): NewEvent => ({
  ...envelope(who, at),
  kind: 'discussion.decided',
  payload: { discussion, suggestion, decision, ...(words === undefined ? {} : { words }) },
});

export const retrievalSurfacedEvent = (
  who: Attribution,
  at: string,
  retrieval: Retrieval,
): NewEvent => ({ ...envelope(who, at), kind: 'retrieval.surfaced', payload: retrieval });

export const plannerOpenedEvent = (who: Attribution, at: string, opening: Opening): NewEvent => ({
  ...envelope(who, at),
  kind: 'planner.opened',
  payload: opening,
});

/** Parses unknown input as one planner event, or throws listing every issue. */
export const parsePlannerEvent = (input: unknown): PlannerEvent => plannerEventSchema.parse(input);
