// What shares words with a block or some text (related.ts): blocks, goals and accepted suggestions.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { discussionDecidedEvent, discussionOpenedEvent, seededEvent } from '../log/events';
import { project } from '../log/project';
import { discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';
import { findRelated, RELATED, renderRelatedView, wordsOf } from './related';
import type { DiscussionState } from './types';

const block = (id: string, text: string, children: readonly object[] = []) => ({
  id,
  type: 'text',
  text,
  children,
});

/** A planner whose Monday holds the given blocks and whose Goals page holds one goal. */
const plannerWith = (monday: readonly object[]) => {
  const base = planner();
  return {
    ...base,
    week: { ...base.week, days: { ...base.week.days, mon: monday, tue: [], notes: [] } },
    lists: [
      {
        id: 'p2',
        name: 'Goals',
        kind: 'doc',
        goals: true,
        items: [{ id: 'g1', type: 'goal', text: 'A steady morning practice' }],
      },
    ],
  };
};

const DOC = plannerWith([
  block('q', 'Read the chapter on rituals as design. Want to try a morning practice.', [
    block('qc', 'rituals again'),
  ]),
  block('m1', 'Morning coffee on the porch'),
  block('m2', 'Morning walk'),
  block('m3', 'Morning pages'),
  block('r', 'Rituals for the end of the week'),
  block('x', 'Fix the bike'),
]);

/** Discussions in which the person accepted a suggestion for m3 and declined one for x. */
const stateWithDecisions = (): DiscussionState => {
  const opening = (id: string, values: Record<string, string>) =>
    discussionOpening(
      DOC,
      EMPTY_DISCUSSIONS,
      {
        blocks: [id],
        text: 'It sounds like an ongoing thread. Is that right?',
        suggestions: [{ block: id, tag: 'thread', values, confidence: 0.7 }],
      },
      newId,
    );
  const kept = opening('m3', { name: 'Writing rituals' });
  const turnedDown = opening('x', { name: 'Ritual repairs' });
  const decide = (open: typeof kept, kind: 'accepted' | 'declined') =>
    discussionDecidedEvent(
      PERSON,
      december(10, 12),
      open.discussion,
      open.comment.suggestions[0]?.id ?? '',
      kind,
    );
  return project(
    logOf([
      seededEvent(PERSON, december(8), DOC),
      discussionOpenedEvent(AGENT, december(10), kept),
      discussionOpenedEvent(AGENT, december(10), turnedDown),
      decide(kept, 'accepted'),
      decide(turnedDown, 'declined'),
    ]),
  ).discussions;
};

describe('wordsOf', () => {
  it('keeps the words that can link two texts: lowercase, singular, not short or common', () => {
    expect([...wordsOf('Read the chapter on Rituals as design. I want to try it!')]).toEqual([
      'read',
      'chapter',
      'ritual',
      'design',
      'try',
    ]);
    expect([...wordsOf('process status meetings')]).toEqual(['process', 'status', 'meeting']);
  });
});

describe('findRelated', () => {
  it('ranks a rare shared word above a common one, and names the words shared, rarest first', () => {
    const related = findRelated(DOC, EMPTY_DISCUSSIONS, { block: 'q' });
    const lines = related.map(({ line }) => line);
    expect(related[0]).toMatchObject({
      line: 'goal g1, Goals: "A steady morning practice"',
      shared: ['practice', 'morning'],
    });
    expect(lines.indexOf('block r, Monday: "Rituals for the end of the week"')).toBeLessThan(
      lines.indexOf('block m1, Monday: "Morning coffee on the porch"'),
    );
  });

  it('leaves out the block and the blocks under it', () => {
    const lines = findRelated(DOC, EMPTY_DISCUSSIONS, { block: 'q' }).map(({ line }) => line);
    expect(lines.some((line) => line.startsWith('block q,') || line.startsWith('block qc,'))).toBe(
      false,
    );
    expect(lines.some((line) => line.startsWith('block x,'))).toBe(false);
  });

  it('includes suggestions the person accepted, and not ones declined', () => {
    const lines = findRelated(DOC, stateWithDecisions(), { block: 'q' }).map(({ line }) => line);
    expect(lines.filter((line) => line.startsWith('accepted suggestion'))).toEqual([
      expect.stringMatching(/, for "Morning pages": Thread · Name: Writing rituals$/),
    ]);
  });

  it('finds what shares words with any text, and asks for a block or text when given neither', () => {
    const lines = findRelated(DOC, EMPTY_DISCUSSIONS, { text: 'bike repairs' }).map(
      ({ line }) => line,
    );
    expect(lines).toEqual(['block x, Monday: "Fix the bike"']);
    expect(() => findRelated(DOC, EMPTY_DISCUSSIONS, { text: ' ' })).toThrow(
      'Give a block id, some text, or both.',
    );
    expect(renderRelatedView(DOC, EMPTY_DISCUSSIONS, { text: 'violin' })).toBe(
      'Nothing else in the planner shares words with it.',
    );
  });

  it('for any planner, lists eight or the limit given, most shared first, each sharing a word and none left out', () => {
    const word = fc.constantFrom('morning', 'ritual', 'walk', 'design', 'cello', 'jaw', 'water');
    const text = fc.array(word, { minLength: 1, maxLength: 4 }).map((words) => words.join(' '));
    const blocks = fc.array(text, { minLength: 1, maxLength: 20 });
    fc.assert(
      fc.property(blocks, text, (texts, query) => {
        const doc = plannerWith(texts.map((one, index) => block(`b${index}`, one)));
        const related = findRelated(doc, EMPTY_DISCUSSIONS, { block: 'b0', text: query });
        expect(related.length).toBeLessThanOrEqual(RELATED.most);
        const longer = findRelated(doc, EMPTY_DISCUSSIONS, { block: 'b0', text: query, limit: 20 });
        expect(longer.length).toBeLessThanOrEqual(20);
        expect(longer.slice(0, related.length)).toEqual(related);
        if (related.length < RELATED.most) expect(longer).toEqual(related);
        expect(related.every(({ shared }) => shared.length > 0)).toBe(true);
        expect(related.every(({ line }) => !line.startsWith('block b0,'))).toBe(true);
        expect(related.map(({ score }) => score)).toEqual(
          related.map(({ score }) => score).toSorted((a, b) => b - a),
        );
      }),
      { numRuns: 200 },
    );
  });
});
