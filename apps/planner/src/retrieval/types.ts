// The shapes of a retrieval (what the planner shows the person from memory) and an opening (a page,
// week, task or block the person opens). EPIC.md Phase 5, step 5.1; DECISIONS.md D-012. A retrieval holds its candidates in the order shown; a candidate's rank is
// its place in that order, counting from 1. A use is never written here: it is read from later events
// (measure.ts).

import { z } from 'zod';
import { REVIEW_LIMIT } from '../discussion/review';

export const TARGET_KINDS = ['block', 'page', 'week', 'task'] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];

/** Something the person can open: a block, a page, an archived week or a task on a Gantt page. */
export const targetShape = z.object({ kind: z.enum(TARGET_KINDS), id: z.string().min(1) });
export type Target = z.infer<typeof targetShape>;

/** The most results search lists (`search.ts` lists at most 60). */
export const SEARCH_LIMIT = 60;

/** What search or the review panel showed. Search holds the query it closed on, trimmed; an empty
 *  query is the list of places search shows before anything is typed. */
export const retrievalShape = z.discriminatedUnion('shownIn', [
  z.object({
    id: z.string().min(1),
    shownIn: z.literal('search'),
    query: z.string(),
    candidates: z.array(targetShape).max(SEARCH_LIMIT).readonly(),
  }),
  z.object({
    id: z.string().min(1),
    shownIn: z.literal('review'),
    /** The ids of the discussions shown (INV-PLN-012). */
    candidates: z.array(z.string().min(1)).max(REVIEW_LIMIT).readonly(),
  }),
]);
export type Retrieval = z.infer<typeof retrievalShape>;
export type SearchRetrieval = Extract<Retrieval, { readonly shownIn: 'search' }>;
export type ReviewRetrieval = Extract<Retrieval, { readonly shownIn: 'review' }>;

/** The person opening a target. One opened from search names the retrieval it came from. */
export const openingShape = z.object({
  target: targetShape,
  retrieval: z.string().min(1).optional(),
});
export type Opening = z.infer<typeof openingShape>;

/** True when two targets name the same thing. */
export const isSameTarget = (a: Target, b: Target): boolean => a.kind === b.kind && a.id === b.id;
