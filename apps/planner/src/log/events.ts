// The planner's events, in the fabric's envelope (DECISIONS.md D-007): the planner shares the
// envelope, its actor grammar and its rule that an agent says why, and keeps its own kinds and
// its own store. Written here, so it meets the house's bar from birth.

import { eventEnvelope, isAgent } from '@dbd/fabric/schema';
import { z } from 'zod';
import type { Op } from './ops';

/** The one space a planner's log belongs to: the person who writes in it. */
export const SPACE = 'danny';
/** Typing, clicking, dragging: the author of the space. */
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
  /** A whole document: the log's first event, or a planner brought in from elsewhere. */
  eventEnvelope.extend({
    kind: z.literal('planner.seeded'),
    payload: z.object({ document: z.record(z.string(), z.unknown()) }),
  }),
  /** One change to the document, as operations (ops.ts). */
  eventEnvelope.extend({
    kind: z.literal('planner.changed'),
    payload: z.object({ ops: z.array(opSchema).readonly() }),
  }),
  /** What is typed on an "+ Add" line before Enter: kept, so nothing lives only in memory. */
  eventEnvelope.extend({
    kind: z.literal('planner.drafted'),
    payload: z.object({ place: z.string(), text: z.string() }),
  }),
]);

/** A planner event, provenance complete: an agent's carries a `because` (INV-FAB-011). */
export const plannerEventSchema = plannerUnion.superRefine((event, ctx) => {
  if (isAgent(event.actor) && !event.because) {
    ctx.addIssue({
      code: 'custom',
      path: ['because'],
      message: `INV-FAB-011: an agent event carries a because; ${event.kind} by ${event.actor} has none`,
    });
  }
});

export type PlannerEvent = z.infer<typeof plannerUnion>;
export type PlannerEventKind = PlannerEvent['kind'];

/** An event as the log is handed it, before the log gives it a step. */
export type NewEvent = PlannerEvent extends infer E
  ? E extends unknown
    ? Omit<E, 'step'>
    : never
  : never;

/** Who is acting, and why, for the events written while they act. */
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

/** Parse unknown input as one planner event, or throw with every issue named. */
export const parsePlannerEvent = (input: unknown): PlannerEvent => plannerEventSchema.parse(input);
