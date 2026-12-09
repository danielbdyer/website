// The planner's log, carried out whole (DECISIONS.md D-009): the shape the Worker's `GET /export`
// answers and Settings › Kept downloads, and what `to-fabric` reads. The log, not a snapshot, so the
// folder is always made from what was written, and the same log always makes the same folder. Keys
// never leave: every event is stripped of them on the way out, as the sync strips them (secrets.ts).
// Pure. Written here, so it meets the house's bar from birth.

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

/** A log, ready to leave the device or the server: in order, and holding no key. */
export const exportOf = (events: readonly PlannerEvent[], exportedAt: string): Export => ({
  format: EXPORT_FORMAT,
  version: 1,
  exportedAt,
  events: events.flatMap((event): readonly PlannerEvent[] => {
    const kept = toShareable(event);
    return kept === undefined ? [] : [{ ...kept, step: event.step }];
  }),
});

/** The events of an export, each checked; throws, naming what is wrong, if it is not one. */
export const eventsOf = (input: unknown): readonly PlannerEvent[] =>
  exportSchema.parse(input).events.map((event) => parsePlannerEvent(event));
