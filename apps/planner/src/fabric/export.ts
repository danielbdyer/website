// Exports the planner's whole log (DECISIONS.md D-009): the format the Worker's `GET /export` returns
// and Settings › Kept downloads, and what `to-fabric` reads. It exports the log, not a snapshot, so the
// folder is always built from what was written, and the same log always gives the same folder. Secrets
// are never exported: they are removed from every event, as the sync removes them (secrets.ts). Pure.

import { z } from 'zod';
import { parsePlannerEvent, type PlannerEvent } from '../log/events';
import { toShareable } from '../sync/secrets';

export const EXPORT_FORMAT = 'dbd.planner.log';

const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(1),
  exportedAt: z.string(),
  events: z.array(z.unknown()),
});

export interface Export {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: 1;
  readonly exportedAt: string;
  readonly events: readonly PlannerEvent[];
}

/** Builds an export of a log: the events in order, with secrets removed. */
export const exportOf = (events: readonly PlannerEvent[], exportedAt: string): Export => ({
  format: EXPORT_FORMAT,
  version: 1,
  exportedAt,
  events: events.flatMap((event): readonly PlannerEvent[] => {
    const kept = toShareable(event);
    return kept === undefined ? [] : [{ ...kept, step: event.step }];
  }),
});

/** Parses and validates the events of an export; throws, naming what is wrong, if it is not one. */
export const eventsOf = (input: unknown): readonly PlannerEvent[] =>
  exportSchema.parse(input).events.map((event) => parsePlannerEvent(event));
