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

  it('refuses a comment with suggestions and no text, since the text is the reading (INV-PLN-013)', () => {
    const read = (text: string) => () =>
      run({
        kind: 'open-discussion',
        input: {
          blocks: ['b2'],
          text,
          suggestions: [{ block: 'b2', tag: 'noticing', values: { about: 'body' } }],
        },
      });
    expect(read('')).toThrow(
      /A comment with suggestions needs text: your one reading of the block/,
    );
    expect(read('  ')).toThrow(/needs text/);
    expect(read('You noticed your jaw tighten — at the standup.')).toThrow(/"an em dash"/);
    expect(
      read(
        'You noticed your jaw tighten at the standup, so I’d note it as about your body. Does it happen at other meetings?',
      ),
    ).not.toThrow();
  });

  it('refuses a comment on a discussion that does not exist', () => {
    expect(() =>
      run({ kind: 'add-comment', discussion: 'd9', input: { text: 'Hello', suggestions: [] } }),
    ).toThrow(/No discussion has id d9/);
  });
});
