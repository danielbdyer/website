// Chooses the discussions the review panel shows (EPIC.md Phase 4). At most three wait on the person
// at a time, oldest first. One that has waited fourteen days fades and is not shown, and no count of
// what is waiting is kept anywhere (INV-PLN-012). A suggestion put off with "later" is due again after
// three days. Time is an argument, as an ISO date. Pure.

import { latestDecision, suggestionsOf } from './fold';
import type { Activity, Discussion, DiscussionState, Suggestion } from './types';

export const REVIEW_LIMIT = 3;
export const FADE_DAYS = 14;
export const LATER_DAYS = 3;

const DAY_MS = 86_400_000;

const daysBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / DAY_MS;

const isPerson = (actor: string): boolean => actor.startsWith('author:');

/** Returns the latest comment or decision in a discussion. */
export const lastActivity = (discussion: Discussion): Activity =>
  [...discussion.comments, ...discussion.decisions].reduce((latest, activity) =>
    activity.at > latest.at ? activity : latest,
  );

/** Returns the suggestions that need a decision now: those with none, and those put off with "later"
 *  at least three days ago. */
export const openSuggestions = (discussion: Discussion, now: string): readonly Suggestion[] =>
  suggestionsOf(discussion).filter((suggestion) => {
    const decision = latestDecision(discussion, suggestion.id);
    return (
      decision === undefined ||
      (decision.kind === 'later' && daysBetween(decision.at, now) >= LATER_DAYS)
    );
  });

/** True when an agent spoke last, or a suggestion needs a decision. */
export const isWaiting = (discussion: Discussion, now: string): boolean =>
  !isPerson(lastActivity(discussion).by) || openSuggestions(discussion, now).length > 0;

/** True when the discussion is waiting and nothing has been said in it for fourteen days. */
export const isFaded = (discussion: Discussion, now: string): boolean =>
  isWaiting(discussion, now) && daysBetween(lastActivity(discussion).at, now) > FADE_DAYS;

/** Returns at most three waiting discussions that have not faded, oldest first. */
export const reviewQueue = (state: DiscussionState, now: string): readonly Discussion[] =>
  Object.values(state.discussions)
    .filter((discussion) => isWaiting(discussion, now) && !isFaded(discussion, now))
    .toSorted((a, b) => lastActivity(a).at.localeCompare(lastActivity(b).at))
    .slice(0, REVIEW_LIMIT);
