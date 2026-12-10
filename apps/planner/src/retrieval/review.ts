// Builds the retrieval for the discussions the review shows, in their order (INV-PLN-016). The review
// panel and the relay each record one when they show the review. Pure.

import type { ReviewRetrieval } from './types';

/** The retrieval for the discussions the review shows, in the order shown. */
export const reviewRetrieval = (id: string, discussions: readonly string[]): ReviewRetrieval => ({
  id,
  shownIn: 'review',
  candidates: discussions,
});
