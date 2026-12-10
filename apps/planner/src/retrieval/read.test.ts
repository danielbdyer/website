// The report read_retrievals gives an agent.

import { describe, expect, it } from 'vitest';
import { measuresOf } from './measure';
import { renderMeasures } from './read';
import { december, logOf, PERSON } from '../discussion/fixtures';
import { plannerOpenedEvent, retrievalSurfacedEvent } from '../log/events';

describe('renderMeasures', () => {
  it('says plainly when nothing has been recorded', () => {
    expect(renderMeasures(measuresOf([], new Map()))).toBe(
      [
        'Search: nothing recorded yet.',
        '',
        'Review panel: never opened yet.',
        '',
        'Openings: 0. Of these, 0 were found some other way than search, such as the sidebar or a link.',
      ].join('\n'),
    );
  });

  it('reports search, the review panel and openings with their numbers', () => {
    const log = logOf([
      retrievalSurfacedEvent(PERSON, december(8), {
        id: 'r1',
        shownIn: 'search',
        query: 'cello',
        candidates: [{ kind: 'page', id: 'p1' }],
      }),
      plannerOpenedEvent(PERSON, december(8), {
        target: { kind: 'page', id: 'p1' },
        retrieval: 'r1',
      }),
      retrievalSurfacedEvent(PERSON, december(8), {
        id: 'r2',
        shownIn: 'search',
        query: 'walk',
        candidates: [],
      }),
      retrievalSurfacedEvent(PERSON, december(9), {
        id: 'v1',
        shownIn: 'review',
        candidates: ['d1'],
      }),
    ]);
    const provenance = new Map([
      [
        'p1',
        { first: december(1), firstBy: 'author:danny', last: december(1), by: ['author:danny'] },
      ],
    ]);
    expect(renderMeasures(measuresOf(log, provenance))).toBe(
      [
        'Search:',
        '- 2 searches; the person opened a result from 1 (50%).',
        '- The opened result was in the first 3 in 50% of searches. Mean reciprocal rank: 0.50.',
        '- R(t): 1 search opened something first written at least a day before.',
        '- By week (Monday: searches, opened from, R(t)):',
        '  2026-12-07: 2, 1, 1',
        '- Recent searches nothing was opened from, newest first: "walk".',
        '',
        'Review panel:',
        '- Opened 1 time, showing 1 discussion. The person answered 0 (0%) before the panel next opened.',
        '',
        'Openings: 1. Of these, 0 were found some other way than search, such as the sidebar or a link.',
      ].join('\n'),
    );
  });
});
