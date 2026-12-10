// A use is never written: it is read from a later opening, decision or reply (INV-PLN-017). These
// tests check each rule of the measures on a small log, then the bounds that hold on any log.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AGENT, december, logOf, PERSON, planner } from '../discussion/fixtures';
import { provenanceOf } from '../fabric/provenance';
import {
  changedEvent,
  discussionCommentedEvent,
  discussionDecidedEvent,
  parsePlannerEvent,
  plannerOpenedEvent,
  retrievalSurfacedEvent,
  seededEvent,
  type NewEvent,
} from '../log/events';
import { MEASURES, measuresOf, weekOf, type Measures } from './measure';
import type { Target } from './types';

const page = (id: string): Target => ({ kind: 'page', id });
const block = (id: string): Target => ({ kind: 'block', id });

const search = (at: string, id: string, query: string, candidates: readonly Target[]): NewEvent =>
  retrievalSurfacedEvent(PERSON, at, { id, shownIn: 'search', query, candidates });
const review = (at: string, id: string, candidates: readonly string[]): NewEvent =>
  retrievalSurfacedEvent(PERSON, at, { id, shownIn: 'review', candidates });
const open = (at: string, target: Target, retrieval?: string): NewEvent =>
  plannerOpenedEvent(PERSON, at, retrieval === undefined ? { target } : { target, retrieval });
const decide = (at: string, discussion: string): NewEvent =>
  discussionDecidedEvent(PERSON, at, discussion, 's1', 'accepted');
const reply = (at: string, discussion: string, who = PERSON): NewEvent =>
  discussionCommentedEvent(who, at, discussion, { id: `c-${at}`, text: 'Yes.', suggestions: [] });

const seed = seededEvent(PERSON, december(1), planner());

const measure = (events: readonly NewEvent[]): Measures => {
  const log = logOf([seed, ...events]);
  return measuresOf(log, provenanceOf(log));
};

describe('search (INV-PLN-017)', () => {
  it('reads nothing as used before anything is shown', () => {
    const { search: measures, openings } = measure([]);
    expect(measures).toMatchObject({ retrievals: 0, used: 0, rate: undefined, mrr: undefined });
    expect(openings).toEqual({ total: 0, missed: 0 });
  });

  it('reads a retrieval as used when an opening names it, at the rank of what was opened', () => {
    const { search: measures, openings } = measure([
      search(december(3), 'r1', 'read', [block('r1'), page('p1')]),
      open(december(3), page('p1'), 'r1'),
    ]);
    expect(measures).toMatchObject({ retrievals: 1, used: 1, rate: 1, hitAtK: 1, mrr: 0.5 });
    expect(openings).toEqual({ total: 1, missed: 0 });
  });

  it('reads a retrieval with no opening as unused, however long the log runs after it', () => {
    const { search: measures } = measure([
      search(december(3), 'r1', 'cello', [block('b1')]),
      open(december(4), block('b1')),
      changedEvent(PERSON, december(5), [{ op: 'set', path: ['week', 'intention'], value: 'x' }]),
    ]);
    expect(measures).toMatchObject({ retrievals: 1, used: 0, rate: 0, hitAtK: 0, mrr: 0 });
  });

  it('counts an opening that names a retrieval which never showed its target as missed', () => {
    const { search: measures, openings } = measure([
      search(december(3), 'r1', 'read', [page('p1')]),
      open(december(3), block('b1'), 'r1'),
      open(december(3), page('p1')),
    ]);
    expect(measures.used).toBe(0);
    expect(openings).toEqual({ total: 2, missed: 2 });
  });

  it('reads only the first opening from a retrieval', () => {
    const { search: measures } = measure([
      search(december(3), 'r1', 'read', [page('p1'), block('r1')]),
      open(december(3), block('r1'), 'r1'),
      open(december(3), page('p1'), 'r1'),
    ]);
    expect(measures).toMatchObject({ used: 1, mrr: 0.5 });
  });

  it('counts a hit only within rank k', () => {
    const candidates = ['a', 'b', 'c', 'd'].map(block);
    const { search: measures } = measure([
      search(december(3), 'r1', 'x', candidates),
      open(december(3), block('d'), 'r1'),
    ]);
    expect(MEASURES.k).toBe(3);
    expect(measures).toMatchObject({ used: 1, hitAtK: 0, mrr: 0.25 });
  });

  it('lists the recent queries nothing was opened from, newest first, each once', () => {
    const { search: measures } = measure([
      search(december(3), 'r1', 'cello', []),
      search(december(3), 'r2', '', []),
      search(december(3), 'r3', 'walk', [page('p1')]),
      search(december(3), 'r4', 'cello', []),
      search(december(3), 'r5', 'read', [page('p1')]),
      open(december(3), page('p1'), 'r5'),
    ]);
    expect(measures.unusedQueries).toEqual(['cello', 'walk']);
  });
});

describe('R(t)', () => {
  const written = changedEvent(PERSON, december(3, 8), [
    { op: 'insert', path: ['lists', { id: 'p1' }, 'items'], id: 'n1', after: null, value: {} },
  ]);

  it('counts an opening of something first written at least a day before the search', () => {
    const { search: measures } = measure([
      search(december(3), 'r1', 'read', [page('p1')]),
      open(december(3), page('p1'), 'r1'),
    ]);
    expect(measures.compounding).toBe(1);
  });

  it('leaves out an opening of something written the same day', () => {
    const { search: measures } = measure([
      written,
      search(december(3), 'r1', 'new', [block('n1')]),
      open(december(3), block('n1'), 'r1'),
    ]);
    expect(measures).toMatchObject({ used: 1, compounding: 0 });
  });

  it('keeps a series by week, the oldest first', () => {
    expect(weekOf('2026-12-06T23:00:00.000Z')).toBe('2026-11-30');
    expect(weekOf('2026-12-07T00:00:00.000Z')).toBe('2026-12-07');
    const { search: measures } = measure([
      search(december(2), 'r1', 'read', [page('p1')]),
      open(december(2), page('p1'), 'r1'),
      search(december(8), 'r2', 'read', [page('p1')]),
      search(december(9), 'r3', 'read', [page('p1')]),
      open(december(9), page('p1'), 'r3'),
    ]);
    expect(measures.series).toEqual([
      { week: '2026-11-30', retrievals: 1, used: 1, compounding: 1 },
      { week: '2026-12-07', retrievals: 2, used: 1, compounding: 1 },
    ]);
  });

  it('keeps the series to the last eight weeks', () => {
    const weekly = Array.from({ length: 12 }, (_, week) =>
      search(new Date(Date.UTC(2026, 8, 7 + week * 7)).toISOString(), `r${week}`, 'x', []),
    );
    const { series } = measure(weekly).search;
    expect(series).toHaveLength(MEASURES.weeks);
    expect(series.at(-1)?.week).toBe('2026-11-23');
  });
});

describe('the review panel (INV-PLN-017)', () => {
  it('reads a discussion as answered when the person decides or replies before the panel next opens', () => {
    const { review: measures } = measure([
      review(december(3, 9), 'v1', ['d1', 'd2', 'd3']),
      decide(december(3, 10), 'd1'),
      reply(december(3, 11), 'd2', AGENT),
      reply(december(3, 11), 'd4'),
      review(december(4, 9), 'v2', ['d2', 'd3']),
      decide(december(4, 9), 'd1'),
      reply(december(4, 9), 'd3'),
      decide(december(4, 10), 'd3'),
    ]);
    expect(measures).toMatchObject({ retrievals: 2, shown: 5, answered: 2, rate: 0.4 });
    expect(measures.minutesToAnswer).toBe(30);
  });

  it('reads nothing as answered when the panel showed nothing', () => {
    const { review: measures } = measure([
      review(december(3), 'v1', []),
      decide(december(3), 'd1'),
    ]);
    expect(measures).toMatchObject({ retrievals: 1, shown: 0, answered: 0, rate: undefined });
  });
});

describe('the event schema (INV-PLN-017)', () => {
  it('has no event for a use', () => {
    const use = { ...open(december(3), page('p1')), step: 1, kind: 'retrieval.used' };
    expect(() => parsePlannerEvent(use)).toThrow();
  });
});

const ids = ['a', 'b', 'c', 'd'];
const target: fc.Arbitrary<Target> = fc.record({
  kind: fc.constantFrom('block' as const, 'page' as const),
  id: fc.constantFrom(...ids, 'p1', 'b1'),
});
const retrievalIds = ['r1', 'r2', 'r3', 'v1', 'v2'];
const at = fc
  .integer({ min: 1, max: 28 })
  .chain((day) => fc.integer({ min: 0, max: 23 }).map((hour) => december(day, hour)));
const event: fc.Arbitrary<NewEvent> = fc.oneof(
  fc
    .tuple(at, fc.constantFrom(...retrievalIds), fc.constantFrom('', 'x', 'y'))
    .chain(([when, id, query]) =>
      fc.array(target, { maxLength: 6 }).map((candidates) => search(when, id, query, candidates)),
    ),
  fc
    .tuple(at, fc.constantFrom(...retrievalIds), fc.subarray(ids, { maxLength: 3 }))
    .map(([when, id, shown]) => review(when, id, shown)),
  fc
    .tuple(at, target, fc.option(fc.constantFrom(...retrievalIds), { nil: undefined }))
    .map(([when, opened, from]) => open(when, opened, from)),
  fc.tuple(at, fc.constantFrom(...ids)).map(([when, discussion]) => decide(when, discussion)),
  fc.tuple(at, fc.constantFrom(...ids)).map(([when, discussion]) => reply(when, discussion)),
);

describe('the measures on any log', () => {
  it('stay within their bounds', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 40 }), (events) => {
        const { search: s, review: r, openings } = measure(events);
        expect(s.used).toBeLessThanOrEqual(s.retrievals);
        expect(s.compounding).toBeLessThanOrEqual(s.used);
        expect(r.answered).toBeLessThanOrEqual(r.shown);
        expect(openings.missed).toBeLessThanOrEqual(openings.total);
        expect(s.unusedQueries.length).toBeLessThanOrEqual(MEASURES.unusedQueries);
        expect(new Set(s.unusedQueries).size).toBe(s.unusedQueries.length);
        expect(s.series.length).toBeLessThanOrEqual(MEASURES.weeks);
        expect(s.series.reduce((sum, week) => sum + week.retrievals, 0)).toBeLessThanOrEqual(
          s.retrievals,
        );
        if (s.rate === undefined) return;
        expect(s.hitAtK).toBeLessThanOrEqual(s.rate);
        expect(s.mrr).toBeLessThanOrEqual(s.rate);
        expect(s.mrr).toBeGreaterThanOrEqual((s.hitAtK ?? 0) / MEASURES.k - 1e-12);
      }),
      { numRuns: 500 },
    );
  });

  it('read use in log order, so the devices’ clocks change only the times and R(t)', () => {
    fc.assert(
      fc.property(fc.array(event, { maxLength: 40 }), at, (events, when) => {
        const asLogged = measure(events);
        const oneClock = measure(events.map((logged) => ({ ...logged, at: when })));
        const counts = ({ search: s, review: r, openings }: Measures) => ({
          search: { ...s, compounding: 0, series: [] },
          review: { ...r, minutesToAnswer: 0 },
          openings,
        });
        expect(counts(oneClock)).toEqual(counts(asLogged));
      }),
      { numRuns: 300 },
    );
  });
});
