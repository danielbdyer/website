// The planner's events, in the fabric's envelope (DECISIONS.md D-007). The planner uses the fabric's
// envelope, its actor format and its rule that an agent event has a `because`, and keeps its own
// event kinds and its own store.

import { eventEnvelope, isAgent } from '@dbd/fabric/schema';
import { z } from 'zod';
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

const plannerUnion = z.discriminatedUnion('kind', [
  /** The whole document, as the log's first event or as an imported planner. */
  eventEnvelope.extend({
    kind: z.literal('planner.seeded'),
    payload: z.object({ document: z.record(z.string(), z.unknown()) }),
  }),
  /** One change to the document, as a list of ops (ops.ts). */
  eventEnvelope.extend({
    kind: z.literal('planner.changed'),
    payload: z.object({ ops: z.array(opSchema).readonly() }),
  }),
  /** A draft's text, saved so it is not lost before Enter is pressed. */
  eventEnvelope.extend({
    kind: z.literal('planner.drafted'),
    payload: z.object({ place: z.string(), text: z.string() }),
  }),
]);

/** Schema for a planner event. An agent's event must have a `because` (INV-FAB-011). */
export const plannerEventSchema = plannerUnion.superRefine((event, ctx) => {
  if (isAgent(event.actor) && !event.because) {
    ctx.addIssue({
      code: 'custom',
      path: ['because'],
      message: `INV-FAB-011: an agent event must have a because; ${event.kind} by ${event.actor} has none`,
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

/** Parses unknown input as one planner event, or throws listing every issue. */
export const parsePlannerEvent = (input: unknown): PlannerEvent => plannerEventSchema.parse(input);
