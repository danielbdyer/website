// Renders the measures of what the planner showed and how it was used, as plain text for the MCP tool
// read_retrievals (EPIC.md Phase 5, step 5.1). Pure.

import type { Measures, ReviewMeasures, SearchMeasures } from './measure';

/** Returns a number with its noun, singular for one. */
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const percent = (rate: number | undefined): string =>
  rate === undefined ? 'none yet' : `${Math.round(rate * 100)}%`;

const searchLines = (search: SearchMeasures, k: number): readonly string[] => {
  if (search.retrievals === 0) return ['Search: nothing recorded yet.'];
  return [
    'Search:',
    `- ${count(search.retrievals, 'search', 'searches')}; the person opened a result from ${search.used} (${percent(search.rate)}).`,
    `- The opened result was in the first ${k} in ${percent(search.hitAtK)} of searches. Mean reciprocal rank: ${(search.mrr ?? 0).toFixed(2)}.`,
    `- R(t): ${count(search.compounding, 'search', 'searches')} opened something first written at least a day before.`,
    '- By week (Monday: searches, opened from, R(t)):',
    ...search.series.map(
      (week) => `  ${week.week}: ${week.retrievals}, ${week.used}, ${week.compounding}`,
    ),
    search.unusedQueries.length === 0
      ? '- Every recent search with a query had a result opened.'
      : `- Recent searches nothing was opened from, newest first: ${search.unusedQueries.map((query) => `"${query}"`).join(', ')}.`,
  ];
};

const reviewLines = (review: ReviewMeasures): readonly string[] => {
  if (review.retrievals === 0) return ['Review panel: never opened yet.'];
  const time =
    review.minutesToAnswer === undefined
      ? ''
      : ` Median time from the panel opening to an answer: ${Math.round(review.minutesToAnswer)} minutes.`;
  return [
    'Review panel:',
    `- Opened ${count(review.retrievals, 'time', 'times')}, showing ${count(review.shown, 'discussion', 'discussions')}. The person answered ${review.answered} (${percent(review.rate)}) before the panel next opened.${time}`,
  ];
};

/** Renders the measures for an agent to read. */
export const renderMeasures = (measures: Measures): string =>
  [
    ...searchLines(measures.search, measures.k),
    '',
    ...reviewLines(measures.review),
    '',
    `Openings: ${measures.openings.total}. Of these, ${measures.openings.missed} ${measures.openings.missed === 1 ? 'was' : 'were'} found some other way than search, such as the sidebar or a link.`,
  ].join('\n');
