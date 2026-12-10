// Reads from the log how what the planner showed was used (EPIC.md Phase 5, step 5.1; INV-PLN-017).
// A use is never written. A search retrieval was used when an opening names it and one of its
// candidates. A discussion the review panel showed was answered when the person decided on one of its
// suggestions or replied in it before the panel next opened. This is the planner's version of the
// fabric's compounding() (packages/fabric/src/compounding.ts). Events are read in log order, never by
// their times, since two devices' clocks can differ. Pure.

import type { PlannerEvent } from '../log/events';
import type { Provenance } from '../fabric/provenance';
import { isSameTarget, type ReviewRetrieval, type SearchRetrieval, type Target } from './types';

const DAY_MS = 86_400_000;

/** k for hit@k, how many weeks the series keeps, how many unused queries are listed, and how old a
 *  target must be for its opening to count toward R(t). */
export const MEASURES = { k: 3, weeks: 8, unusedQueries: 10, compoundingAgeMs: DAY_MS } as const;

/** How one search retrieval was used. */
export interface SearchResult {
  readonly retrieval: string;
  readonly at: string;
  readonly query: string;
  /** The rank of the candidate the person opened from it, or undefined when nothing was opened. */
  readonly usedRank: number | undefined;
  /** True when the opened candidate was first written at least a day before the search: R(t). */
  readonly compounds: boolean;
}

/** One week's search retrievals, by its Monday (UTC), so R(t)'s slope can be read. */
export interface WeekPoint {
  readonly week: string;
  readonly retrievals: number;
  readonly used: number;
  readonly compounding: number;
}

export interface SearchMeasures {
  readonly retrievals: number;
  readonly used: number;
  /** used / retrievals; undefined before any retrieval. */
  readonly rate: number | undefined;
  /** Retrievals whose opened candidate was within rank k, over all retrievals. */
  readonly hitAtK: number | undefined;
  /** Mean reciprocal rank of the opened candidate, zero for a retrieval nothing was opened from. */
  readonly mrr: number | undefined;
  /** R(t): retrievals from which the person opened something first written at least a day before. */
  readonly compounding: number;
  /** The most recent queries nothing was opened from, newest first, each once. */
  readonly unusedQueries: readonly string[];
  readonly series: readonly WeekPoint[];
}

export interface ReviewMeasures {
  readonly retrievals: number;
  /** Discussions shown, counting each time the panel opened. */
  readonly shown: number;
  readonly answered: number;
  /** answered / shown; undefined before the panel showed anything. */
  readonly rate: number | undefined;
  /** The median minutes from the panel opening to the answer. */
  readonly minutesToAnswer: number | undefined;
}

export interface Measures {
  readonly k: number;
  readonly search: SearchMeasures;
  readonly review: ReviewMeasures;
  /** Openings, and those no retrieval led to: found some other way, such as the sidebar or a link. */
  readonly openings: { readonly total: number; readonly missed: number };
}

type RetrievalEvent = Extract<PlannerEvent, { readonly kind: 'retrieval.surfaced' }>;
type OpeningEvent = Extract<PlannerEvent, { readonly kind: 'planner.opened' }>;
type AnswerEvent = Extract<
  PlannerEvent,
  { readonly kind: 'discussion.decided' } | { readonly kind: 'discussion.commented' }
>;

interface Showing<R> {
  readonly at: string;
  readonly retrieval: R;
}

const isOpened = (event: PlannerEvent): event is OpeningEvent => event.kind === 'planner.opened';

const searchesIn = (events: readonly PlannerEvent[]): readonly Showing<SearchRetrieval>[] =>
  events.flatMap((event) =>
    event.kind === 'retrieval.surfaced' && event.payload.shownIn === 'search'
      ? [{ at: event.at, retrieval: event.payload }]
      : [],
  );

const isReview = (
  event: PlannerEvent,
): event is RetrievalEvent & { readonly payload: ReviewRetrieval } =>
  event.kind === 'retrieval.surfaced' && event.payload.shownIn === 'review';

const isAnswer = (event: PlannerEvent): event is AnswerEvent =>
  (event.kind === 'discussion.decided' || event.kind === 'discussion.commented') &&
  event.actor.startsWith('author:');

const mean = (values: readonly number[]): number | undefined =>
  values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0) / values.length;

const median = (values: readonly number[]): number | undefined => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return undefined;
  return sorted.length % 2 === 1
    ? sorted[middle]
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
};

/** The first target opened from each retrieval, by the retrieval's id. */
const firstOpenedFrom = (openings: readonly OpeningEvent[]): ReadonlyMap<string, Target> =>
  openings.reduce((opened, { payload }) => {
    const { retrieval } = payload;
    return retrieval === undefined || opened.has(retrieval)
      ? opened
      : opened.set(retrieval, payload.target);
  }, new Map<string, Target>());

const isOldEnough = (provenance: Provenance, target: Target, at: string): boolean => {
  const first = provenance.get(target.id)?.first;
  return first !== undefined && Date.parse(at) - Date.parse(first) >= MEASURES.compoundingAgeMs;
};

const resultOf =
  (opened: ReadonlyMap<string, Target>, provenance: Provenance) =>
  ({ at, retrieval }: Showing<SearchRetrieval>): SearchResult => {
    const target = opened.get(retrieval.id);
    const index =
      target === undefined
        ? -1
        : retrieval.candidates.findIndex((candidate) => isSameTarget(candidate, target));
    const usedTarget = index === -1 ? undefined : target;
    return {
      retrieval: retrieval.id,
      at,
      query: retrieval.query,
      usedRank: index === -1 ? undefined : index + 1,
      compounds: usedTarget !== undefined && isOldEnough(provenance, usedTarget, at),
    };
  };

/** Returns the Monday (UTC) of the week a time falls in, as yyyy-mm-dd. */
export const weekOf = (at: string): string => {
  const day = new Date(at);
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - sinceMonday))
    .toISOString()
    .slice(0, 10);
};

const addToWeek = (
  point: WeekPoint | undefined,
  week: string,
  result: SearchResult,
): WeekPoint => ({
  week,
  retrievals: (point?.retrievals ?? 0) + 1,
  used: (point?.used ?? 0) + (result.usedRank === undefined ? 0 : 1),
  compounding: (point?.compounding ?? 0) + (result.compounds ? 1 : 0),
});

const seriesOf = (results: readonly SearchResult[]): readonly WeekPoint[] =>
  [
    ...results
      .reduce((weeks, result) => {
        const week = weekOf(result.at);
        return weeks.set(week, addToWeek(weeks.get(week), week, result));
      }, new Map<string, WeekPoint>())
      .values(),
  ]
    .toSorted((a, b) => a.week.localeCompare(b.week))
    .slice(-MEASURES.weeks);

const unusedQueriesIn = (results: readonly SearchResult[]): readonly string[] =>
  [
    ...new Set(
      results
        .flatMap((result) =>
          result.usedRank === undefined && result.query !== '' ? [result.query] : [],
        )
        .toReversed(),
    ),
  ].slice(0, MEASURES.unusedQueries);

/** Search's measures, from its retrievals and the openings that name them. */
export const searchResults = (
  events: readonly PlannerEvent[],
  provenance: Provenance,
): readonly SearchResult[] =>
  searchesIn(events).map(resultOf(firstOpenedFrom(events.filter(isOpened)), provenance));

const searchMeasuresOf = (results: readonly SearchResult[]): SearchMeasures => {
  const ranks = results.map((result) => result.usedRank);
  return {
    retrievals: results.length,
    used: ranks.filter((rank) => rank !== undefined).length,
    rate: mean(ranks.map((rank) => (rank === undefined ? 0 : 1))),
    hitAtK: mean(ranks.map((rank) => (rank !== undefined && rank <= MEASURES.k ? 1 : 0))),
    mrr: mean(ranks.map((rank) => (rank === undefined ? 0 : 1 / rank))),
    compounding: results.filter((result) => result.compounds).length,
    unusedQueries: unusedQueriesIn(results),
    series: seriesOf(results),
  };
};

interface ReviewWalk {
  /** The panel's latest showing, read so far. */
  readonly latest: Showing<ReviewRetrieval> | undefined;
  /** The minutes to each answer, keyed by the showing's id and the discussion. The walk owns this map
   *  and adds to it, so a long log is read in one pass. */
  readonly answers: Map<string, number>;
}

const minutesBetween = (from: string, to: string): number =>
  Math.max(0, (Date.parse(to) - Date.parse(from)) / 60_000);

/** Takes one event into the walk. When the panel opens, its showing becomes the latest. The person's
 *  first answer to a discussion the latest showing named is counted once. */
const walkReview = (walk: ReviewWalk, event: PlannerEvent): ReviewWalk => {
  if (isReview(event)) return { ...walk, latest: { at: event.at, retrieval: event.payload } };
  const { latest } = walk;
  if (!isAnswer(event) || latest === undefined) return walk;
  const { discussion } = event.payload;
  const key = `${latest.retrieval.id} ${discussion}`;
  if (!latest.retrieval.candidates.includes(discussion) || walk.answers.has(key)) return walk;
  return { ...walk, answers: walk.answers.set(key, minutesBetween(latest.at, event.at)) };
};

const reviewMeasuresOf = (events: readonly PlannerEvent[]): ReviewMeasures => {
  const showings = events.filter(isReview);
  const shown = showings.reduce((sum, event) => sum + event.payload.candidates.length, 0);
  const minutes = [
    ...events
      .reduce<ReviewWalk>(walkReview, { latest: undefined, answers: new Map() })
      .answers.values(),
  ];
  return {
    retrievals: showings.length,
    shown,
    answered: minutes.length,
    rate: shown === 0 ? undefined : minutes.length / shown,
    minutesToAnswer: median(minutes),
  };
};

/** Counts the openings, and those no search retrieval that showed their target led to. */
const openingsOf = (events: readonly PlannerEvent[]) => {
  const searches = new Map(searchesIn(events).map(({ retrieval }) => [retrieval.id, retrieval]));
  const openings = events.filter(isOpened);
  const isLed = ({ payload }: OpeningEvent): boolean =>
    payload.retrieval !== undefined &&
    searches
      .get(payload.retrieval)
      ?.candidates.some((candidate) => isSameTarget(candidate, payload.target)) === true;
  return { total: openings.length, missed: openings.filter((opening) => !isLed(opening)).length };
};

/** How what the planner showed was used, read from the log. Pure. */
export const measuresOf = (events: readonly PlannerEvent[], provenance: Provenance): Measures => ({
  k: MEASURES.k,
  search: searchMeasuresOf(searchResults(events, provenance)),
  review: reviewMeasuresOf(events),
  openings: openingsOf(events),
});
