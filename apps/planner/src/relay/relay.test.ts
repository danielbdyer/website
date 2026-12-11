// Tests for what the relay writes for the person and how it shows the review (relay.ts).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseDocument, plainText } from '../agent/blocks';
import { discussionOpening } from '../discussion/check';
import { AGENT, december, logOf, newId, planner } from '../discussion/fixtures';
import { EMPTY_DISCUSSIONS, latestDecision } from '../discussion/fold';
import { AUTHOR, discussionOpenedEvent, seededEvent, authored, type NewEvent } from '../log/events';
import { project, type Projection } from '../log/project';
import {
  describeEvents,
  paragraphsOf,
  parseCommand,
  parseSheet,
  relayWrites,
  renderQueue,
  textSource,
  type RelayCommand,
} from './relay';
import { sourcesOf } from '../source/source';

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

const base: readonly NewEvent[] = [
  seededEvent(authored, december(9), planner()),
  discussionOpenedEvent(AGENT, december(10), opening),
];
const projectionAfter = (events: readonly NewEvent[]): Projection =>
  project(logOf([...base, ...events]));
const now = december(10, 12);

const eventsOf = (projection: Projection, command: RelayCommand): readonly NewEvent[] =>
  relayWrites(projection, command, now, newId).flatMap(({ events }) => events);

/** The events an answer sheet writes over the opened discussion. */
const answer = (sheet: string, before: readonly NewEvent[] = []): readonly NewEvent[] =>
  eventsOf(projectionAfter(before), { kind: 'answer', sheet: parseSheet(sheet) });

const decisionsAfter = (events: readonly NewEvent[]) => {
  const discussion = projectionAfter(events).discussions.discussions[opening.discussion];
  return parts.map((part) => discussion && latestDecision(discussion, part));
};

describe('the relay reads an answer sheet', () => {
  it('reads each kind of line, by number', () => {
    expect(
      parseSheet(
        [
          '7.2 all',
          '7.3 all but 1 3',
          '# a note',
          '',
          '7.4 later',
          '7.2.5 revise Not about recovering',
          '7 say It was Nov 26',
        ].join('\n'),
      ),
    ).toEqual([
      { text: '7.2 all', kind: 'take', discussion: 7, packet: 2, drop: [] },
      { text: '7.3 all but 1 3', kind: 'take', discussion: 7, packet: 3, drop: [1, 3] },
      { text: '7.4 later', kind: 'later', discussion: 7, packet: 4 },
      {
        text: '7.2.5 revise Not about recovering',
        kind: 'revise',
        discussion: 7,
        packet: 2,
        part: 5,
        words: 'Not about recovering',
      },
      { text: '7 say It was Nov 26', kind: 'say', discussion: 7, words: 'It was Nov 26' },
    ]);
  });

  it('refuses a line it cannot read, and says what a line can be', () => {
    ['7.2 accept', '7 all', '7.2.5 revise', '7.2 all but', '7.2 all but 9', 'seven all'].forEach(
      (line) => {
        expect(() => parseSheet(line)).toThrow(/Each line of a sheet/u);
      },
    );
  });

  it('reads a sheet from the words, or from the input', () => {
    expect(parseCommand(['answer', '1.1', 'all'], 'thu')).toMatchObject({
      sheet: [{ kind: 'take', discussion: 1, packet: 1 }],
    });
    expect(parseCommand(['answer'], 'thu', '1.1 later\n1 say ok')).toMatchObject({
      sheet: [{ kind: 'later' }, { kind: 'say' }],
    });
    expect(() => parseCommand(['answer'], 'thu', '')).toThrow(/empty/u);
    expect(() => parseCommand(['accept'], 'thu')).toThrow(/Commands/u);
  });

  it('writes to today or a day named, a paragraph a block, named by its heading or first words', () => {
    expect(parseCommand(['write', 'today', 'Walked', 'by', 'the', 'water'], 'thu')).toEqual({
      kind: 'write',
      day: 'thu',
      name: 'Walked by the water',
      paragraphs: ['Walked by the water'],
    });
    expect(parseCommand(['write', 'mon', '-'], 'thu', 'One\nline.\n\n\nTwo.')).toEqual({
      kind: 'write',
      day: 'mon',
      name: 'One line.',
      paragraphs: ['One line.', 'Two.'],
    });
    expect(
      parseCommand(['write', 'wed', '-'], 'thu', '\n# Return to work\nFirst.\n\nSecond.'),
    ).toEqual({
      kind: 'write',
      day: 'wed',
      name: 'Return to work',
      paragraphs: ['First.', 'Second.'],
    });
    expect(textSource('one two three four five six seven eight nine').name).toBe(
      'one two three four five six seven eight…',
    );
    expect(paragraphsOf('  \n\n ')).toEqual([]);
    expect(() => parseCommand(['write', 'mon', '-'], 'thu', '# Only a name')).toThrow(
      /Give the text/u,
    );
  });
});

describe('what an answer sheet writes', () => {
  it('takes a packet as the person: the parts dropped are declined, the rest accepted', () => {
    const events = answer('1.1 all but 2');
    expect(events.every((event) => event.actor === AUTHOR)).toBe(true);
    expect(decisionsAfter(events).map((decision) => decision?.kind)).toEqual([
      'accepted',
      'declined',
      'accepted',
    ]);
  });

  it('accepts every open part but the ones dropped, whatever is dropped', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 3 }), { maxLength: 5 }), (drop) => {
        const line = drop.length === 0 ? '1.1 all' : `1.1 all but ${drop.join(' ')}`;
        const kinds = decisionsAfter(answer(line)).map((decision) => decision?.kind);
        expect(kinds.filter((kind) => kind === 'declined')).toHaveLength(new Set(drop).size);
        expect(kinds.filter((kind) => kind === 'accepted')).toHaveLength(3 - new Set(drop).size);
      }),
    );
  });

  it('writes a revision with the person’s words first, so taking the packet keeps it', () => {
    const events = answer('1.1 all\n1.1.2 revise It is my recital, not hers');
    expect(decisionsAfter(events).map((decision) => decision?.kind)).toEqual([
      'accepted',
      'revised',
      'accepted',
    ]);
    expect(decisionsAfter(events)[1]?.words).toBe('It is my recital, not hers');
  });

  it('writes a reply as the person', () => {
    const events = answer('1 say It is the winter one.');
    const discussion = projectionAfter(events).discussions.discussions[opening.discussion];
    expect(discussion?.comments.at(-1)).toMatchObject({
      by: AUTHOR,
      text: 'It is the winter one.',
    });
  });

  it('puts a packet off, and then has nothing open to take', () => {
    const later = answer('1.1 later');
    expect(later).toHaveLength(3);
    expect(answer('1.1 all', later)).toEqual([]);
  });

  it('refuses a discussion, packet or part that is not there', () => {
    expect(() => answer('2.1 all')).toThrow(/No discussion has number 2/u);
    expect(() => answer('1.2 all')).toThrow(/has 1 packets, not 2/u);
    expect(() => answer('1.1.4 revise No')).toThrow(/has 3 parts, not 4/u);
  });

  it('says what each line wrote', () => {
    const written = relayWrites(
      projectionAfter([]),
      { kind: 'answer', sheet: parseSheet('1.1.1 revise Mine\n1.1 all but 2\n1 say Thanks') },
      now,
      newId,
    );
    expect(written.map(({ said, events }) => `${said}: ${describeEvents(events)}`)).toEqual([
      '1.1.1 revise Mine: 1 revised',
      '1.1 all but 2: 1 declined, 1 accepted',
      '1 say Thanks: 1 reply',
    ]);
  });

  it('takes in dictated paragraphs as the person’s source, with a line in the day, in one event', () => {
    const events = eventsOf(projectionAfter([]), {
      kind: 'write',
      day: 'thu',
      name: 'Walked by the water',
      paragraphs: ['Walked by the water', 'Slept well'],
    });
    expect(events).toHaveLength(1);
    const document = parseDocument(projectionAfter(events).document);
    const [source] = sourcesOf(document);
    expect(source).toMatchObject({
      name: 'Walked by the water',
      kind: 'source',
      source: { medium: 'text', received: now, from: AUTHOR },
    });
    expect(source?.items?.map((block) => plainText(block))).toEqual([
      'Walked by the water',
      'Slept well',
    ]);
    expect(document.week.days?.thu?.at(-1)).toMatchObject({ type: 'source', page: source?.id });
  });
});

describe('the queue the relay shows', () => {
  it('draws each packet with its number and the state of each part, and records what it showed', () => {
    const projection = projectionAfter([]);
    const text = renderQueue(projection, now);
    expect(text).toContain('## Discussion 1');
    expect(text).toContain('packet 1.1: Is this the concert?');
    expect(text.match(/· open/gu)).toHaveLength(3);
    const [shown] = eventsOf(projection, { kind: 'queue' });
    expect(shown).toMatchObject({
      kind: 'retrieval.surfaced',
      payload: { shownIn: 'review', candidates: [opening.discussion] },
    });
  });

  it('shows a revision with the person’s words', () => {
    const revised = answer('1.1.2 revise My recital');
    expect(renderQueue(projectionAfter(revised), now)).toContain('· revised: "My recital"');
  });

  it('says so when nothing is waiting', () => {
    const answered = projectionAfter(answer('1.1 later'));
    expect(renderQueue(answered, now)).toBe('Nothing is waiting on the person.');
    expect(eventsOf(answered, { kind: 'queue' })).toEqual([]);
  });
});
