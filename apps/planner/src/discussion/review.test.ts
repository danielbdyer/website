// Tests for the review panel's choice of discussions (review.ts, INV-PLN-012).

import { describe, expect, it } from 'vitest';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  type NewEvent,
} from '../log/events';
import { project } from '../log/project';
import { discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';
import { isFaded, isWaiting, REVIEW_LIMIT, reviewQueue } from './review';

/** Opens a discussion with one suggestion on block b1, on a day of December. */
const openOn = (day: number) => {
  const open = discussionOpening(
    planner(),
    EMPTY_DISCUSSIONS,
    {
      blocks: ['b1'],
      text: `Day ${String(day)}?`,
      suggestions: [{ block: 'b1', tag: 'question', sentence: 'This is a question.', values: {} }],
    },
    newId,
  );
  return {
    open,
    suggestion: open.comment.suggestions[0]?.id ?? '',
    event: discussionOpenedEvent(AGENT, december(day), open),
  };
};

const stateOf = (events: readonly NewEvent[]) => project(logOf(events)).discussions;

describe('the review queue', () => {
  it('shows at most three waiting discussions, oldest first', () => {
    const opened = [5, 3, 8, 4, 7].map(openOn);
    const queue = reviewQueue(stateOf(opened.map(({ event }) => event)), december(10));
    expect(queue).toHaveLength(REVIEW_LIMIT);
    expect(queue.map((discussion) => discussion.comments[0]?.text)).toEqual([
      'Day 3?',
      'Day 4?',
      'Day 5?',
    ]);
  });

  it('lets a discussion fade after fourteen days without an answer', () => {
    const { open, event } = openOn(1);
    const state = stateOf([event]);
    const discussion = state.discussions[open.discussion];
    expect(discussion && isFaded(discussion, december(14))).toBe(false);
    expect(discussion && isFaded(discussion, december(16))).toBe(true);
    expect(reviewQueue(state, december(16))).toEqual([]);
  });

  it('stops waiting once the person has decided every suggestion and spoken last', () => {
    const { open, suggestion, event } = openOn(10);
    const state = stateOf([
      event,
      discussionDecidedEvent(PERSON, december(10, 12), open.discussion, suggestion, 'declined'),
    ]);
    const discussion = state.discussions[open.discussion];
    expect(discussion && isWaiting(discussion, december(11))).toBe(false);
  });

  it('waits again when an agent replies to the person', () => {
    const { open, suggestion, event } = openOn(10);
    const state = stateOf([
      event,
      discussionDecidedEvent(PERSON, december(10, 12), open.discussion, suggestion, 'accepted'),
      discussionCommentedEvent(AGENT, december(11), open.discussion, {
        id: 'c',
        text: 'And then?',
        suggestions: [],
      }),
    ]);
    expect(reviewQueue(state, december(11, 12)).map((one) => one.id)).toEqual([open.discussion]);
  });

  it('brings a suggestion put off with later back after three days', () => {
    const { open, suggestion, event } = openOn(10);
    const state = stateOf([
      event,
      discussionDecidedEvent(PERSON, december(10, 12), open.discussion, suggestion, 'later'),
    ]);
    expect(reviewQueue(state, december(12))).toEqual([]);
    expect(reviewQueue(state, december(13, 13)).map((one) => one.id)).toEqual([open.discussion]);
  });
});
