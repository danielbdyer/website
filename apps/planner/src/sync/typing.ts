// Combines a run of typing into fewer events before it is shared. Every keystroke is still its own
// event in this device's log (INV-PLN-001). What the server stores is the last event of each run, with
// the steps of the ones it covers, so the shared log grows with what is written, not with each key.

import type { NewEvent, PlannerEvent } from '../log/events';

/** The longest pause within a run, in milliseconds. */
const LONGEST_PAUSE_MS = 10_000;
/** The most events one event may cover. */
const MOST_COVERED = 200;

/** Where an event types, or undefined if it is not typing. Typing is a draft, or a change that only
 *  sets text (and the planner's `updatedAt`) without adding, moving or removing anything. */
const typingPlace = (event: PlannerEvent): string | undefined => {
  if (event.because !== undefined || event.causedBy !== undefined) return undefined;
  if (event.kind === 'planner.drafted') return JSON.stringify(['draft', event.payload.place]);
  if (event.kind !== 'planner.changed') return undefined;
  const { ops } = event.payload;
  const isText = ops.every(
    (op) =>
      op.op === 'set' &&
      (typeof op.value === 'string' || (op.path.length === 1 && op.path[0] === 'updatedAt')),
  );
  const setsText = ops.some((op) => op.op === 'set' && typeof op.value === 'string');
  return isText && setsText ? JSON.stringify(ops.map((op) => op.path)) : undefined;
};

export const isTyping = (event: PlannerEvent): boolean => typingPlace(event) !== undefined;

/** True if `next` continues the typing in `last`. Both set the same paths, so applying `next` alone
 *  gives the same planner as applying both. */
const continues = (last: PlannerEvent, next: PlannerEvent): boolean => {
  const place = typingPlace(next);
  const pause = Date.parse(next.at) - Date.parse(last.at);
  return (
    place !== undefined &&
    place === typingPlace(last) &&
    last.actor === next.actor &&
    pause >= 0 &&
    pause <= LONGEST_PAUSE_MS &&
    coveredSteps(last).length < MOST_COVERED
  );
};

/** Returns the steps of the events that `event` covers: those of the run it is the last of. */
export const coveredSteps = (event: NewEvent): readonly number[] =>
  event.kind === 'planner.changed' || event.kind === 'planner.drafted' ? (event.covers ?? []) : [];

const withCovered = (event: PlannerEvent, last: PlannerEvent): PlannerEvent =>
  event.kind === 'planner.changed' || event.kind === 'planner.drafted'
    ? { ...event, covers: [...coveredSteps(last), last.step, ...coveredSteps(event)] }
    : event;

/** Combines each run of typing into its last event, which covers the others. Other events are kept as
 *  they are, in order. */
export const combineTyping = (events: readonly PlannerEvent[]): readonly PlannerEvent[] =>
  events.reduce<readonly PlannerEvent[]>((combined, event) => {
    const last = combined.at(-1);
    return last !== undefined && continues(last, event)
      ? [...combined.slice(0, -1), withCovered(event, last)]
      : [...combined, event];
  }, []);
