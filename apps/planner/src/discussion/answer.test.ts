// Tests for the person's answer to a packet (answer.ts).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { discussionDecidedEvent, discussionOpenedEvent, type NewEvent } from '../log/events';
import { project } from '../log/project';
import { decisionsFor, openParts, takeLabel, type Answer } from './answer';
import { discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';

const ids = fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 8 });

describe('an answer to a packet', () => {
  it('accepts each open part not dropped, and declines each dropped one', () => {
    fc.assert(
      fc.property(ids, fc.array(fc.uuid()), (open, others) => {
        const dropped = [...open.filter((_, index) => index % 2 === 0), ...others];
        const decisions = decisionsFor(open, { kind: 'take', dropped });
        expect(decisions.map(({ suggestion }) => suggestion)).toEqual(open);
        decisions.forEach(({ suggestion, kind }) => {
          expect(kind).toBe(dropped.includes(suggestion) ? 'declined' : 'accepted');
        });
      }),
    );
  });

  it('puts every open part off when the packet is put off', () => {
    fc.assert(
      fc.property(ids, (open) => {
        const answer: Answer = { kind: 'later' };
        expect(decisionsFor(open, answer).every(({ kind }) => kind === 'later')).toBe(true);
      }),
    );
  });

  it('labels the take button by what it will do', () => {
    expect(takeLabel(1, 0)).toBe('Accept');
    expect(takeLabel(1, 1)).toBe('Decline');
    expect(takeLabel(3, 0)).toBe('Accept all');
    expect(takeLabel(3, 1)).toBe('Accept 2, decline 1');
    expect(takeLabel(3, 3)).toBe('Decline all');
  });
});

describe('the open parts of a packet', () => {
  const open = discussionOpening(
    planner(),
    EMPTY_DISCUSSIONS,
    {
      blocks: ['b1'],
      text: '',
      suggestions: [
        { block: 'b1', tag: 'question', values: {}, confidence: 0.9 },
        { block: 'b1', tag: 'question', values: {}, confidence: 0.6 },
        { block: 'b1', tag: 'question', values: {}, confidence: 0.3 },
      ],
    },
    newId,
  );
  const [first, second, third] = open.comment.suggestions.map(({ id }) => id);
  const discussionAfter = (events: readonly NewEvent[]) =>
    project(logOf([discussionOpenedEvent(AGENT, december(10), open), ...events])).discussions
      .discussions[open.discussion];

  it('are the parts with no decision, and those put off three days ago or more', () => {
    const discussion = discussionAfter([
      discussionDecidedEvent(PERSON, december(10, 10), open.discussion, first ?? '', 'accepted'),
      discussionDecidedEvent(PERSON, december(10, 11), open.discussion, second ?? '', 'later'),
    ]);
    expect(discussion && openParts(discussion, open.comment.id, december(10, 12))).toEqual([third]);
    expect(discussion && openParts(discussion, open.comment.id, december(13, 12))).toEqual([
      second,
      third,
    ]);
  });

  it('are none for a comment that is not in the discussion', () => {
    const discussion = discussionAfter([]);
    expect(discussion && openParts(discussion, 'no-such-comment', december(10, 12))).toEqual([]);
  });
});
