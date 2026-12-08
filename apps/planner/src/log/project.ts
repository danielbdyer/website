// The planner, as a projection of its log: a pure fold, one event at a time. The same log always
// projects the same planner (INV-PLN-003). A checkpoint is a projection kept so loading starts
// from it, not from the first event. Written here, so it meets the house's bar from birth.

import type { PlannerEvent } from './events';
import { applyOps } from './ops';

export interface Projection {
  /** The planner document, or undefined before the log's first seed. */
  readonly document: Readonly<Record<string, unknown>> | undefined;
  /** What sits on each "+ Add" line, by place, not yet entered. */
  readonly drafts: Readonly<Record<string, string>>;
  /** The step of the last event folded in; 0 before any. */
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

/** One event, folded into a projection. */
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

/** Events, folded in order from a starting projection. */
export const project = (events: readonly PlannerEvent[], from: Projection = EMPTY): Projection =>
  events.reduce(fold, from);
