// Tests for turning an agent's request into one checked event (changes.ts).

import { describe, expect, it } from 'vitest';
import { parsePlannerEvent } from '../log/events';
import type { CommentInput } from './check';
import { applyDiscussionChange, type DiscussionChange } from './changes';
import { AGENT, december, newId, planner } from './fixtures';
import { EMPTY_DISCUSSIONS, withDiscussionEvents } from './fold';
import { STARTER_SCHEMA } from './starter';

const run = (change: DiscussionChange) =>
  applyDiscussionChange(planner(), EMPTY_DISCUSSIONS, change, AGENT, december(10), newId);

describe('a discussion change', () => {
  it('opens a discussion as one agent event, with its reason, and names the new ids', () => {
    const {
      events: [event],
      summary,
    } = run({
      kind: 'open-discussion',
      input: {
        blocks: ['b2'],
        text: 'Where else does that happen?',
        suggestions: [
          {
            block: 'b2',
            tag: 'noticing',
            values: { about: 'body' },
            confidence: 0.6,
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
      /^Opened discussion 1 \(id \S+\) about b2, with schema v0\. Suggestions: \S+ \(noticing for b2\)\.\n/,
    );
  });

  it('defines a schema, and tells the agent the person chooses it', () => {
    const { events, summary } = run({
      kind: 'define-schema',
      schema: { ...STARTER_SCHEMA, id: 'v1', parent: 'v0', note: 'Adds a place tag.' },
    });
    expect(events.map(({ kind }) => kind)).toEqual(['schema.defined']);
    expect(summary).toBe(
      'Defined schema v1. It is a proposal, since it adds nothing to v0, the schema in use. It is used once the person chooses it in the planner. To add to v0 without waiting, call add_to_schema with only what is new. To take this proposal back, call withdraw_schema.',
    );
  });

  it('adds only what an agent sends to the schema in use, which is in use at once', () => {
    const decision = {
      name: 'decision',
      description: 'A choice the person is making.',
      fields: [{ name: 'name', description: 'The choice.', kind: 'text' as const }],
    };
    const { events, summary } = run({
      kind: 'add-to-schema',
      additions: { id: 'v1', note: 'Adds a decision tag.', tags: [decision], prompts: [] },
    });
    const [event] = events;
    expect(event?.kind === 'schema.defined' ? event.payload.schema.tags : []).toHaveLength(
      STARTER_SCHEMA.tags.length + 1,
    );
    expect(summary).toBe(
      'Defined schema v1, v0 with what you added. It only adds to v0, the schema in use, so it is in use now. It adds: decision.',
    );
  });

  it('withdraws a proposal, and refuses to withdraw the schema in use', () => {
    const defined = run({
      kind: 'define-schema',
      schema: { ...STARTER_SCHEMA, id: 'v1', parent: 'v0', note: 'Rewords.' },
    }).events;
    const state = withDiscussionEvents(EMPTY_DISCUSSIONS, defined);
    const withdraw = (schema: string) =>
      applyDiscussionChange(
        planner(),
        state,
        { kind: 'withdraw-schema', schema },
        AGENT,
        december(11),
        newId,
      );
    expect(withdraw('v1').events.map(({ kind }) => kind)).toEqual(['schema.withdrawn']);
    expect(() => withdraw('v0')).toThrow(/v0 is the starter schema\. It can't be withdrawn\./);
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

  it('takes a packet with one short question or none, and refuses more (INV-PLN-013)', () => {
    const noticing = { block: 'b2', tag: 'noticing', values: { about: 'body' }, confidence: 0.6 };
    const send =
      (text: string, suggestions = [noticing]) =>
      () =>
        run({ kind: 'open-discussion', input: { blocks: ['b2'], text, suggestions } });
    expect(send('')).not.toThrow();
    expect(send('Does it happen at other meetings?')).not.toThrow();
    const oneQuestion = /one question of at most 12 words, or nothing/;
    expect(send('You noticed your jaw tighten. I would note it as about your body.')).toThrow(
      oneQuestion,
    );
    expect(send('Is it the standup? Or every meeting?')).toThrow(oneQuestion);
    expect(
      send('Does this tension in your jaw come up at other meetings in the week too?'),
    ).toThrow(oneQuestion);
    expect(send('Does it happen — at other meetings?')).toThrow(/"an em dash"/);
    expect(
      send(
        '',
        Array.from({ length: 6 }, () => noticing),
      ),
    ).toThrow(/A packet carries at most 5 suggestions/);
    expect(send('', [{ ...noticing, confidence: 1.5 }])).toThrow(/a confidence from 0 to 1/);
  });

  it('refuses a quote that is not in the block, or that has no value (INV-PLN-018)', () => {
    const send = (quotes: Readonly<Record<string, string>>) => () =>
      run({
        kind: 'open-discussion',
        input: {
          blocks: ['b2'],
          text: '',
          suggestions: [
            { block: 'b2', tag: 'noticing', values: { about: 'body' }, quotes, confidence: 0.6 },
          ],
        },
      });
    expect(send({ about: 'my   JAW tighten' })).not.toThrow();
    expect(send({ about: 'my jaw ached' })).toThrow(
      /The quote "my jaw ached" for field about of tag noticing is not in block b2/,
    );
    expect(send({ missing: 'jaw' })).toThrow(/has a quote but no value/);
  });

  it('shows the agent its packet as the person will see it', () => {
    const { summary } = run({
      kind: 'open-discussion',
      input: {
        blocks: ['b1'],
        text: 'Is the cello yours or hers?',
        suggestions: [
          {
            block: 'b1',
            tag: 'person',
            values: { name: 'Mom', relation: 'mother' },
            quotes: { name: 'mom' },
            confidence: 0.9,
          },
        ],
      },
    });
    expect(summary.split('\n').slice(1)).toEqual([
      '',
      'As the person will see it:',
      'b1: Call [Mom]¹ about the cello',
      '¹ Person, 90%: Name: Mom · Relation: mother (inferred)',
      'Question: Is the cello yours or hers?',
    ]);
  });

  it('refuses a comment on a discussion that does not exist', () => {
    expect(() =>
      run({ kind: 'add-comment', discussion: 'd9', input: { text: 'Hello', suggestions: [] } }),
    ).toThrow(/No discussion has number or id d9/);
  });

  it('takes plain points and parents, and refuses a point under itself or two under each other', () => {
    const send = (suggestions: CommentInput['suggestions']) => () =>
      run({ kind: 'open-discussion', input: { blocks: ['b1', 'b3'], text: '', suggestions } });
    const walk = { block: 'b3', values: { text: 'Walk' }, confidence: 0.5 };
    expect(
      send([
        { ...walk, quotes: { text: 'Walk by the water' } },
        {
          block: 'b3',
          values: { text: 'Mom' },
          quotes: { text: 'Mom' },
          parent: 'walk',
          confidence: 0.5,
        },
      ]),
    ).not.toThrow();
    expect(send([{ ...walk, values: { text: 'Walk', about: 'body' } }])).toThrow(
      /A point with no tag has one value, text: its words/,
    );
    expect(send([{ ...walk, parent: 'Walk' }])).toThrow(/The point "Walk" can't sit under itself/);
    expect(
      send([
        { ...walk, parent: 'Water' },
        { ...walk, values: { text: 'Water' }, parent: 'Walk' },
      ]),
    ).toThrow(/The points "Walk" and "Water" sit under each other/);
    expect(send([{ ...walk, quotes: { text: 'Call Nana' } }])).toThrow(
      /The quote "Call Nana" for the point’s words is not in any of the discussion’s 2 blocks/,
    );
  });
});
