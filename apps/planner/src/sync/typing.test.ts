import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { changedEvent, draftedEvent, seededEvent, type PlannerEvent } from '../log/events';
import { project } from '../log/project';
import { combineTyping, coveredSteps } from './typing';

const who = { actor: 'author:danny' } as const;
const at = (seconds: number) => new Date(Date.UTC(2026, 11, 8, 9, 0, seconds)).toISOString();
const seed: PlannerEvent = {
  ...seededEvent(who, at(0), { a: '', b: '', list: [{ id: 'x', text: '' }], done: false }),
  step: 1,
};

const setText = (path: readonly (string | { readonly id: string })[], value: string) => ({
  op: 'set' as const,
  path,
  value,
});

/** One thing a person does: type in one of three places, draft, tick, or remove and add an item. */
const act = fc.record({
  kind: fc.constantFrom('a', 'b', 'item', 'draft', 'tick', 'remove', 'insert'),
  text: fc.string({ maxLength: 6 }),
  pause: fc.constantFrom(0, 1, 1, 1, 30),
});

const eventOf = (kind: string, text: string, time: string) => {
  if (kind === 'draft') return draftedEvent(who, time, 'mon', text);
  if (kind === 'tick')
    return changedEvent(who, time, [{ op: 'set', path: ['done'], value: text !== '' }]);
  if (kind === 'remove')
    return changedEvent(who, time, [{ op: 'remove', path: ['list'], id: 'x' }]);
  if (kind === 'insert') {
    const value = { id: 'x', text };
    return changedEvent(who, time, [{ op: 'insert', path: ['list'], id: 'x', after: null, value }]);
  }
  const path = kind === 'item' ? ['list', { id: 'x' }, 'text'] : [kind];
  return changedEvent(who, time, [setText(path, text)]);
};

const logOf = (acts: readonly { kind: string; text: string; pause: number }[]) =>
  acts.reduce<{ readonly events: readonly PlannerEvent[]; readonly clock: number }>(
    ({ events, clock }, { kind, text, pause }) => ({
      events: [...events, { ...eventOf(kind, text, at(clock + pause)), step: events.length + 1 }],
      clock: clock + pause,
    }),
    { events: [seed], clock: 0 },
  ).events;

describe('combineTyping', () => {
  it('gives the same planner, and covers every event once (INV-PLN-026)', () => {
    fc.assert(
      fc.property(fc.array(act, { maxLength: 60 }), (acts) => {
        const events = logOf(acts);
        const combined = combineTyping(events);
        expect(project(combined)).toEqual(project(events));
        expect(combined.flatMap((event) => [...coveredSteps(event), event.step])).toEqual(
          events.map((event) => event.step),
        );
        expect(combineTyping(combined)).toEqual(combined);
      }),
      { numRuns: 400 },
    );
  });

  it('combines a run in one place, and starts again after a pause or in another place', () => {
    const typed = logOf([
      { kind: 'a', text: 'M', pause: 1 },
      { kind: 'a', text: 'Mo', pause: 1 },
      { kind: 'a', text: 'Mom', pause: 1 },
      { kind: 'a', text: 'Mom!', pause: 30 },
      { kind: 'b', text: 'T', pause: 1 },
      { kind: 'tick', text: 'yes', pause: 1 },
      { kind: 'tick', text: '', pause: 1 },
    ]);
    expect(combineTyping(typed).map((event) => event.step)).toEqual([1, 4, 5, 6, 7, 8]);
  });

  it("never combines an agent's changes, which each carry a reason", () => {
    const agent = { actor: 'agent:claude', because: 'He asked for it' };
    const events = [2, 3].map(
      (step): PlannerEvent => ({
        ...changedEvent(agent, at(step), [setText(['a'], String(step))]),
        step,
      }),
    );
    expect(combineTyping(events)).toEqual(events);
  });
});
