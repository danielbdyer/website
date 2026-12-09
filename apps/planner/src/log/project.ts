// Computes the planner as a projection of its log: a pure fold over the events, one at a time. The
// same log always gives the same planner (INV-PLN-003). A checkpoint is a stored projection, so
// loading starts from it instead of from the first event.

import type { PlannerEvent } from './events';
import { applyOps } from './ops';

export interface Projection {
  /** The planner document, or undefined before the log's first seed. */
  readonly document: Readonly<Record<string, unknown>> | undefined;
  /** Drafts, by place. */
  readonly drafts: Readonly<Record<string, string>>;
  /** The step of the last event applied; 0 before any. */
  readonly step: number;
}

export const EMPTY: Projection = { document: undefined, drafts: {}, step: 0 };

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
  }
};

/** Applies events in order, starting from `from`. */
export const project = (events: readonly PlannerEvent[], from: Projection = EMPTY): Projection =>
  events.reduce(fold, from);
