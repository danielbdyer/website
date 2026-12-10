// A planner, actors and a log builder for the discussion tests.

import {
  parsePlannerEvent,
  type Attribution,
  type NewEvent,
  type PlannerEvent,
} from '../log/events';

export const PERSON: Attribution = { actor: 'author:danny' };
export const AGENT: Attribution = { actor: 'agent:claude', because: 'A test.' };

/** Returns an ISO time on a day of December 2026, at an hour. */
export const december = (day: number, hour = 9): string =>
  new Date(Date.UTC(2026, 11, day, hour)).toISOString();

export const newId = (): string => crypto.randomUUID();

/** Gives events their steps and parses each, as the log would. */
export const logOf = (events: readonly NewEvent[]): readonly PlannerEvent[] =>
  events.map((event, index) => parsePlannerEvent({ ...event, step: index + 1 }));

const days = {
  mon: [
    {
      id: 'b1',
      type: 'todo',
      text: 'Call Mom about the cello',
      done: false,
      children: [{ id: 'b1c', type: 'bullet', text: 'after lunch' }],
    },
  ],
  tue: [{ id: 'b2', type: 'text', text: 'Noticed my jaw tighten in the standup' }],
  wed: [],
  thu: [],
  fri: [],
  weekend: [],
  notes: [{ id: 'b3', type: 'bullet', text: 'Walk by the water' }],
};

export const planner = () => ({
  version: 1,
  week: { id: 'w1', start: '2026-12-07', intention: 'Slow mornings', days },
  archive: [],
  lists: [
    { id: 'p1', name: 'Reading', kind: 'doc', items: [{ id: 'r1', type: 'text', text: 'Gilead' }] },
  ],
  folders: [],
  routines: [],
  settings: {},
});
