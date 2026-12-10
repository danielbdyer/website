// Tests for turning an agent's request into one checked event (changes.ts).

import { describe, expect, it } from 'vitest';
import { parsePlannerEvent } from '../log/events';
import { applyDiscussionChange, type DiscussionChange } from './changes';
import { AGENT, december, newId, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';
import { STARTER_SCHEMA } from './starter';

const run = (change: DiscussionChange) =>
  applyDiscussionChange(planner(), EMPTY_DISCUSSIONS, change, AGENT, december(10), newId);

describe('a discussion change', () => {
  it('opens a discussion as one agent event, with its reason, and names the new ids', () => {
    const { event, summary } = run({
      kind: 'open-discussion',
      input: {
        blocks: ['b2'],
        text: 'Where else does that happen?',
        suggestions: [
          {
            block: 'b2',
            tag: 'noticing',
            sentence: 'It sounds like you noticed something about your body. Is that right?',
            values: { about: 'body' },
          },
        ],
      },
    });
    expect(parsePlannerEvent({ ...event, step: 1 })).toMatchObject({
      kind: 'discussion.opened',
      actor: 'agent:claude',
      because: 'A test.',
    });
    expect(summary).toMatch(
      /^Opened discussion \S+ about b2, with schema v0\. Suggestions: \S+ \(noticing for b2\)\.$/,
    );
  });

  it('defines a schema, and tells the agent the person chooses it', () => {
    const { event, summary } = run({
      kind: 'define-schema',
      schema: { ...STARTER_SCHEMA, id: 'v1', parent: 'v0', note: 'Adds a place tag.' },
    });
    expect(event.kind).toBe('schema.defined');
    expect(summary).toBe(
      'Defined schema v1. It is used once the person chooses it in the planner.',
    );
  });

  it('refuses a comment that uses a phrasing the person asked agents not to use', () => {
    const open = (text: string) => () =>
      run({ kind: 'open-discussion', input: { blocks: ['b3'], text, suggestions: [] } });
    expect(open('A walk — or a way back to the body?')).toThrow(
      /asked agents not to use, like "an em dash": "—"\. Write it plainly and send it again\./,
    );
    expect(open('Is that the one that counts?')).toThrow(/like "the one that counts"/);
    expect(open('Where do you walk?')).not.toThrow();
  });

  it('refuses a suggestion with no sentence, or with a sentence the person asked agents not to write (INV-PLN-013)', () => {
    const suggest = (sentence?: string) => () =>
      run({
        kind: 'open-discussion',
        input: {
          blocks: ['b2'],
          text: '',
          suggestions: [{ block: 'b2', tag: 'noticing', sentence, values: { about: 'body' } }],
        },
      });
    expect(suggest()).toThrow(/The noticing suggestion for b2 needs a sentence/);
    expect(suggest('  ')).toThrow(/needs a sentence/);
    expect(
      suggest('It sounds like you noticed something — about your body. Is that right?'),
    ).toThrow(/The sentence of the noticing suggestion for b2 uses a phrasing .*"an em dash"/);
    expect(
      suggest('It sounds like you noticed something about your body. Is that right?'),
    ).not.toThrow();
  });

  it('refuses a comment on a discussion that does not exist', () => {
    expect(() =>
      run({ kind: 'add-comment', discussion: 'd9', input: { text: 'Hello', suggestions: [] } }),
    ).toThrow(/No discussion has id d9/);
  });
});
