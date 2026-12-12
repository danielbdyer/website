// Computes the planner as a projection of its log: a pure fold over the events, one at a time. The
// same log always gives the same planner (INV-PLN-003). A checkpoint is a stored projection, so
// loading starts from it instead of from the first event. Discussions are folded separately from
// the document and never change it (INV-PLN-011).

import { EMPTY_DISCUSSIONS, foldDiscussion } from '../discussion/fold';
import type { DiscussionState } from '../discussion/types';
import type { PlannerEvent } from './events';
import { applyOps } from './ops';

export interface Projection {
  /** The planner document, or undefined before the log's first seed. */
  readonly document: Readonly<Record<string, unknown>> | undefined;
  /** Drafts, by place. */
  readonly drafts: Readonly<Record<string, string>>;
  /** Schemas and discussions (src/discussion). */
  readonly discussions: DiscussionState;
  /** The step of the last event applied; 0 before any. */
  readonly step: number;
}

export const EMPTY: Projection = {
  document: undefined,
  drafts: {},
  discussions: EMPTY_DISCUSSIONS,
  step: 0,
};

/** Returns a stored projection with every field, so a checkpoint written before a field existed
 *  still loads. */
export const completeProjection = (stored: Partial<Projection>): Projection => ({
  ...EMPTY,
  ...stored,
});

const asDocument = (value: unknown): Readonly<Record<string, unknown>> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : undefined;

const withDraft = (drafts: Readonly<Record<string, string>>, place: string, text: string) => {
  const { [place]: _old, ...rest } = drafts;
  return text === '' ? rest : { ...rest, [place]: text };
};

/** Applies one event to a projection. */
export const fold = (state: Projection, event: PlannerEvent): Projection => {
  const step = Math.max(state.step, event.step);
  switch (event.kind) {
    case 'planner.seeded': {
      return { ...state, document: event.payload.document, step };
    }
    case 'planner.changed': {
      return { ...state, document: asDocument(applyOps(state.document, event.payload.ops)), step };
    }
    case 'planner.drafted': {
      return {
        ...state,
        drafts: withDraft(state.drafts, event.payload.place, event.payload.text),
        step,
      };
    }
    case 'schema.defined':
    case 'schema.chosen':
    case 'schema.withdrawn':
    case 'discussion.opened':
    case 'discussion.commented':
    case 'discussion.decided': {
      return { ...state, discussions: foldDiscussion(state.discussions, event), step };
    }
    // What was shown and opened never changes the planner or its discussions (INV-PLN-014).
    case 'retrieval.surfaced':
    case 'planner.opened': {
      return { ...state, step };
    }
  }
};

/** Applies events in order, starting from `from`. */
export const project = (events: readonly PlannerEvent[], from: Projection = EMPTY): Projection =>
  events.reduce(fold, from);
