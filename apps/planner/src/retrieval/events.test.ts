// Retrievals and openings never change the planner or its discussions (INV-PLN-014), and only the
// person writes them (INV-PLN-015).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AGENT, december, logOf, PERSON, planner } from '../discussion/fixtures';
import {
  changedEvent,
  draftedEvent,
  parsePlannerEvent,
  plannerOpenedEvent,
  retrievalSurfacedEvent,
  schemaChosenEvent,
  seededEvent,
  type NewEvent,
} from '../log/events';
import { project } from '../log/project';
import { SEARCH_LIMIT, TARGET_KINDS, type Opening, type Retrieval, type Target } from './types';

const word = fc.stringMatching(/^[a-z]{1,8}$/);
const target: fc.Arbitrary<Target> = fc.record({
  kind: fc.constantFrom(...TARGET_KINDS),
  id: word,
});
const retrieval: fc.Arbitrary<Retrieval> = fc.oneof(
  fc.record({
    id: word,
    shownIn: fc.constant('search' as const),
    query: fc.string({ maxLength: 12 }),
    candidates: fc.array(target, { maxLength: 8 }),
  }),
  fc.record({
    id: word,
    shownIn: fc.constant('review' as const),
    candidates: fc.array(word, { maxLength: 3 }),
  }),
);
const opening: fc.Arbitrary<Opening> = fc.oneof(
  fc.record({ target }),
  fc.record({ target, retrieval: word }),
);
const recorded: fc.Arbitrary<NewEvent> = fc.oneof(
  retrieval.map((shown) => retrievalSurfacedEvent(PERSON, december(3), shown)),
  opening.map((opened) => plannerOpenedEvent(PERSON, december(3), opened)),
);

const writing: fc.Arbitrary<NewEvent> = fc.oneof(
  word.map((text) =>
    changedEvent(PERSON, december(2), [{ op: 'set', path: ['week', 'intention'], value: text }]),
  ),
  word.map((text) => draftedEvent(PERSON, december(2), 'week:mon', text)),
  fc.constant(schemaChosenEvent(PERSON, december(2), 'v0')),
);

const insertAll = (
  events: readonly NewEvent[],
  inserts: readonly (readonly [number, NewEvent])[],
): readonly NewEvent[] =>
  inserts.reduce<readonly NewEvent[]>((log, [place, event]) => {
    const at = place % (log.length + 1);
    return [...log.slice(0, at), event, ...log.slice(at)];
  }, events);

describe('retrievals and openings and the planner (INV-PLN-014)', () => {
  it('leave the planner, its drafts and its discussions as the log without them would', () => {
    fc.assert(
      fc.property(
        fc.array(writing, { maxLength: 8 }),
        fc.array(fc.tuple(fc.nat(), recorded), { minLength: 1, maxLength: 8 }),
        (writes, inserts) => {
          const base = [seededEvent(PERSON, december(1), planner()), ...writes];
          const without = project(logOf(base));
          const withRecords = project(logOf(insertAll(base, inserts)));
          expect({ ...withRecords, step: 0 }).toEqual({ ...without, step: 0 });
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('who records what was shown and opened (INV-PLN-015)', () => {
  const shown: Retrieval = { id: 'r1', shownIn: 'search', query: 'cello', candidates: [] };
  const opened: Opening = { target: { kind: 'page', id: 'p1' }, retrieval: 'r1' };
  const parsing = (event: NewEvent) => () => parsePlannerEvent({ ...event, step: 1 });

  it('accepts them from the person', () => {
    expect(parsing(retrievalSurfacedEvent(PERSON, december(3), shown))).not.toThrow();
    expect(parsing(plannerOpenedEvent(PERSON, december(3), opened))).not.toThrow();
  });

  it('refuses them from an agent, the runtime or an import', () => {
    for (const who of [AGENT, { actor: 'runtime' }, { actor: 'import:localStorage' }]) {
      expect(parsing(retrievalSurfacedEvent(who, december(3), shown))).toThrow(/INV-PLN-015/);
      expect(parsing(plannerOpenedEvent(who, december(3), opened))).toThrow(/INV-PLN-015/);
    }
  });
});

describe('the shape of a retrieval', () => {
  const parsing = (payload: unknown) => () =>
    parsePlannerEvent({
      ...retrievalSurfacedEvent(PERSON, december(3), payload as Retrieval),
      step: 1,
    });
  const page = { kind: 'page', id: 'p1' };

  it('holds at most what search lists and what the review panel shows', () => {
    const many = Array.from({ length: SEARCH_LIMIT + 1 }, () => page);
    expect(parsing({ id: 'r', shownIn: 'search', query: 'a', candidates: many })).toThrow();
    expect(
      parsing({ id: 'r', shownIn: 'search', query: 'a', candidates: many.slice(1) }),
    ).not.toThrow();
    expect(parsing({ id: 'r', shownIn: 'review', candidates: ['a', 'b', 'c', 'd'] })).toThrow();
  });

  it('refuses a retrieval with no id, shown in an unknown place, or naming an unknown kind of target', () => {
    expect(parsing({ id: '', shownIn: 'search', query: '', candidates: [] })).toThrow();
    expect(parsing({ id: 'r', shownIn: 'elsewhere', candidates: [] })).toThrow();
    expect(
      parsing({ id: 'r', shownIn: 'search', query: '', candidates: [{ kind: 'tag', id: 'x' }] }),
    ).toThrow();
  });
});
