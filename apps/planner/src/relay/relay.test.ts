// Tests for what the relay writes for the person and how it shows the review (relay.ts).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { everyBlock, parseDocument, plainText } from '../agent/blocks';
import { discussionOpening } from '../discussion/check';
import { AGENT, december, logOf, newId, planner } from '../discussion/fixtures';
import { EMPTY_DISCUSSIONS, latestDecision } from '../discussion/fold';
import {
  AUTHOR,
  discussionOpenedEvent,
  seededEvent,
  authored,
  type NewEvent,
} from '../log/events';
import { project, type Projection } from '../log/project';
import { parseCommand, relayEvents, renderQueue } from './relay';

const opening = discussionOpening(
  planner(),
  EMPTY_DISCUSSIONS,
  {
    blocks: ['b1'],
    text: 'Is this the concert?',
    suggestions: [
      { block: 'b1', tag: 'question', values: {}, confidence: 0.9 },
      { block: 'b1', tag: 'question', values: {}, confidence: 0.6 },
      { block: 'b1', tag: 'question', values: {}, confidence: 0.3 },
    ],
  },
  newId,
);
const parts = opening.comment.suggestions.map(({ id }) => id);
const ids = { discussion: opening.discussion, comment: opening.comment.id };

const base: readonly NewEvent[] = [
  seededEvent(authored, december(9), planner()),
  discussionOpenedEvent(AGENT, december(10), opening),
];
const projectionAfter = (events: readonly NewEvent[]): Projection =>
  project(logOf([...base, ...events]));
const now = december(10, 12);

describe('the relay reads a command', () => {
  it('takes a packet with the numbers of the parts to drop', () => {
    expect(parseCommand(['take', 'd1', 'c1', '2', '3'], 'thu')).toEqual({
      kind: 'take',
      discussion: 'd1',
      comment: 'c1',
      drop: [2, 3],
    });
  });

  it('writes to today, or to a day named', () => {
    expect(parseCommand(['write', 'today', 'Walked', 'by', 'the', 'water'], 'thu')).toEqual({
      kind: 'write',
      day: 'thu',
      text: 'Walked by the water',
    });
    expect(parseCommand(['write', 'mon', 'Slept'], 'thu')).toMatchObject({ day: 'mon' });
  });

  it('refuses a part number out of range, a missing id and an unknown command', () => {
    expect(() => parseCommand(['take', 'd1', 'c1', '9'], 'thu')).toThrow(/from 1 to 8/u);
    expect(() => parseCommand(['later', 'd1'], 'thu')).toThrow(/packet's id/u);
    expect(() => parseCommand(['accept'], 'thu')).toThrow(/Commands/u);
  });
});

describe('what the relay writes', () => {
  it('takes a packet as the person: the parts dropped are declined, the rest accepted', () => {
    const events = relayEvents(
      projectionAfter([]),
      { kind: 'take', ...ids, drop: [2] },
      now,
      newId,
    );
    expect(events.every((event) => event.actor === AUTHOR)).toBe(true);
    const discussion = projectionAfter(events).discussions.discussions[opening.discussion];
    expect(parts.map((part) => discussion && latestDecision(discussion, part)?.kind)).toEqual([
      'accepted',
      'declined',
      'accepted',
    ]);
  });

  it('accepts every open part but the ones dropped, whatever is dropped', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 3 }), { maxLength: 5 }), (drop) => {
        const events = relayEvents(projectionAfter([]), { kind: 'take', ...ids, drop }, now, newId);
        const declined = events.filter(
          (event) => event.kind === 'discussion.decided' && event.payload.decision === 'declined',
        );
        expect(events).toHaveLength(3);
        expect(declined).toHaveLength(new Set(drop).size);
      }),
    );
  });

  it('puts a packet off, and then has nothing open to take', () => {
    const later = relayEvents(projectionAfter([]), { kind: 'later', ...ids }, now, newId);
    expect(later).toHaveLength(3);
    expect(() =>
      relayEvents(projectionAfter(later), { kind: 'take', ...ids, drop: [] }, now, newId),
    ).toThrow(/has a decision/u);
  });

  it('writes a reply as the person', () => {
    const events = relayEvents(
      projectionAfter([]),
      { kind: 'reply', discussion: opening.discussion, text: 'It is the winter one.' },
      now,
      newId,
    );
    const discussion = projectionAfter(events).discussions.discussions[opening.discussion];
    expect(discussion?.comments.at(-1)).toMatchObject({ by: AUTHOR, text: 'It is the winter one.' });
  });

  it('writes a dictated block to the day', () => {
    const events = relayEvents(
      projectionAfter([]),
      { kind: 'write', day: 'thu', text: 'Walked by the water' },
      now,
      newId,
    );
    const blocks = everyBlock(parseDocument(projectionAfter(events).document));
    expect(blocks.map(({ block }) => plainText(block))).toContain('Walked by the water');
  });

  it('refuses a discussion or packet that is not there', () => {
    const projection = projectionAfter([]);
    expect(() =>
      relayEvents(projection, { kind: 'later', discussion: 'nope', comment: 'c' }, now, newId),
    ).toThrow(/No discussion/u);
    expect(() =>
      relayEvents(projection, { kind: 'later', ...ids, comment: 'nope' }, now, newId),
    ).toThrow(/no packet/u);
  });
});

describe('the queue the relay shows', () => {
  it('draws each packet with its id and the state of each part, and records what it showed', () => {
    const projection = projectionAfter([]);
    const text = renderQueue(projection, now);
    expect(text).toContain(`## Discussion ${opening.discussion}`);
    expect(text).toContain(`packet ${opening.comment.id}: Is this the concert?`);
    expect(text.match(/· open/gu)).toHaveLength(3);
    const [shown] = relayEvents(projection, { kind: 'queue' }, now, newId);
    expect(shown).toMatchObject({
      kind: 'retrieval.surfaced',
      payload: { shownIn: 'review', candidates: [opening.discussion] },
    });
  });

  it('says so when nothing is waiting', () => {
    const later = relayEvents(projectionAfter([]), { kind: 'later', ...ids }, now, newId);
    const answered = projectionAfter(later);
    expect(renderQueue(answered, now)).toBe('Nothing is waiting on the person.');
    expect(relayEvents(answered, { kind: 'queue' }, now, newId)).toEqual([]);
  });
});
