// Tests for the discussion events and their fold (fold.ts, check.ts, src/log/events.ts).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  parsePlannerEvent,
  schemaChosenEvent,
  schemaDefinedEvent,
  schemaWithdrawnEvent,
  type NewEvent,
} from '../log/events';
import { project } from '../log/project';
import { checkSchema, discussionComment, discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import {
  EMPTY_DISCUSSIONS,
  findDiscussion,
  latestDecision,
  proposedSchema,
  schemaInUse,
  withdrawRefusal,
} from './fold';
import { STARTER_SCHEMA } from './starter';

const opening = () =>
  discussionOpening(
    planner(),
    EMPTY_DISCUSSIONS,
    {
      blocks: ['b1'],
      text: 'Who is the call for?',
      suggestions: [
        {
          block: 'b1',
          tag: 'person',
          values: { name: 'Mom', relation: 'mother' },
          confidence: 0.9,
        },
      ],
    },
    newId,
  );

describe('who may write a discussion event (INV-PLN-009)', () => {
  it('refuses a decision by an agent', () => {
    const event = discussionDecidedEvent(AGENT, december(10), 'd1', 's1', 'accepted');
    expect(() => parsePlannerEvent({ ...event, step: 1 })).toThrow(/INV-PLN-009/);
  });

  it('refuses a schema choice by an agent', () => {
    const event = schemaChosenEvent(AGENT, december(10), 'v1');
    expect(() => parsePlannerEvent({ ...event, step: 1 })).toThrow(/INV-PLN-009/);
  });

  it('accepts both from the person, and a discussion or schema from an agent', () => {
    const events = [
      schemaDefinedEvent(AGENT, december(10), { ...STARTER_SCHEMA, id: 'v1', parent: 'v0' }),
      schemaChosenEvent(PERSON, december(10), 'v1'),
      discussionOpenedEvent(AGENT, december(10), opening()),
      discussionDecidedEvent(PERSON, december(10), 'd1', 's1', 'accepted'),
    ];
    expect(logOf(events)).toHaveLength(4);
  });
});

describe('the fold', () => {
  it('opens a discussion with its anchors quoted, its first comment and its suggestion', () => {
    const open = opening();
    const { discussions } = project(logOf([discussionOpenedEvent(AGENT, december(10), open)]));
    const discussion = discussions.discussions[open.discussion];
    expect(discussion?.anchors).toEqual([{ block: 'b1', quote: 'Call Mom about the cello' }]);
    expect(discussion?.comments[0]).toMatchObject({
      by: 'agent:claude',
      text: 'Who is the call for?',
      suggestions: [
        {
          block: 'b1',
          tag: 'person',
          values: { name: 'Mom' },
        },
      ],
    });
  });

  it('adds comments in order and counts the latest decision on a suggestion', () => {
    const open = opening();
    const suggestion = open.comment.suggestions[0]?.id ?? '';
    const reply = { id: 'c2', text: 'For both of us.', suggestions: [] };
    const { discussions } = project(
      logOf([
        discussionOpenedEvent(AGENT, december(10), open),
        discussionCommentedEvent(PERSON, december(10, 10), open.discussion, reply),
        discussionDecidedEvent(PERSON, december(10, 11), open.discussion, suggestion, 'later'),
        discussionDecidedEvent(PERSON, december(12), open.discussion, suggestion, 'accepted'),
      ]),
    );
    const discussion = discussions.discussions[open.discussion];
    expect(discussion?.comments.map((comment) => comment.text)).toEqual([
      'Who is the call for?',
      'For both of us.',
    ]);
    expect(discussion?.decisions).toHaveLength(2);
    expect(discussion && latestDecision(discussion, suggestion)?.kind).toBe('accepted');
  });

  it('changes nothing for an event naming what does not exist', () => {
    const { discussions } = project(
      logOf([
        discussionCommentedEvent(PERSON, december(10), 'nowhere', {
          id: 'c',
          text: 'Hi',
          suggestions: [],
        }),
        discussionDecidedEvent(PERSON, december(10), 'nowhere', 's', 'declined'),
        schemaChosenEvent(PERSON, december(10), 'v9'),
      ]),
    );
    expect(discussions).toEqual(EMPTY_DISCUSSIONS);
  });

  it('keeps the first definition of a schema id and uses the schema the person chose', () => {
    const first = { ...STARTER_SCHEMA, id: 'v1', parent: 'v0', note: 'First.' };
    const { discussions } = project(
      logOf([
        schemaDefinedEvent(AGENT, december(10), first),
        schemaDefinedEvent(AGENT, december(11), { ...first, note: 'Second.' }),
      ]),
    );
    expect(discussions.schemas.v1?.note).toBe('First.');
    expect(schemaInUse(discussions).id).toBe('v0');
    expect(proposedSchema(discussions)?.id).toBe('v1');
    const afterChoice = project(logOf([schemaChosenEvent(PERSON, december(12), 'v1')]), {
      ...project([]),
      discussions,
    });
    expect(schemaInUse(afterChoice.discussions).id).toBe('v1');
    expect(proposedSchema(afterChoice.discussions)).toBeUndefined();
  });
});

describe('the checks', () => {
  it('refuses a block that does not exist, and a suggestion for a block not discussed', () => {
    const ask = (blocks: readonly string[], block: string) => () =>
      discussionOpening(
        planner(),
        EMPTY_DISCUSSIONS,
        {
          blocks,
          text: 'This reads as a question. Is it one?',
          suggestions: [{ block, tag: 'question', values: {}, confidence: 0.5 }],
        },
        newId,
      );
    expect(ask(['nope'], 'nope')).toThrow(/No block has id nope/);
    expect(ask(['b1'], 'b2')).toThrow(/not about block b2/);
  });

  it('refuses a comment with neither text nor a suggestion', () => {
    const open = opening();
    const state = project(logOf([discussionOpenedEvent(AGENT, december(10), open)])).discussions;
    expect(() =>
      discussionComment(planner(), state, open.discussion, { text: ' ', suggestions: [] }, newId),
    ).toThrow(/needs text or a suggestion/);
  });

  it('brings a block the discussion was not about into it, and refuses one not in the planner', () => {
    const open = opening();
    const state = project(logOf([discussionOpenedEvent(AGENT, december(10), open)])).discussions;
    const comment = (block: string) =>
      discussionComment(
        planner(),
        state,
        '1',
        { text: '', suggestions: [{ block, tag: 'noticing', values: {}, confidence: 0.6 }] },
        newId,
      );
    const writing = comment('b2');
    expect(writing.anchors).toEqual([
      { block: 'b2', quote: 'Noticed my jaw tighten in the standup' },
    ]);
    const after = project(
      logOf([
        discussionOpenedEvent(AGENT, december(10), open),
        discussionCommentedEvent(
          AGENT,
          december(11),
          open.discussion,
          writing.comment,
          writing.anchors,
        ),
      ]),
    ).discussions;
    expect(after.discussions[open.discussion]?.anchors.map(({ block }) => block)).toEqual([
      'b1',
      'b2',
    ]);
    expect(() => comment('nope')).toThrow(/No block has id nope/);
  });

  it('takes a quote from the person’s reply or revision, and refuses one found in neither', () => {
    const open = opening();
    const suggestion = open.comment.suggestions[0]?.id ?? '';
    const reply = { id: 'c2', text: 'It was on Nov 26.', suggestions: [] };
    const state = project(
      logOf([
        discussionOpenedEvent(AGENT, december(10), open),
        discussionCommentedEvent(PERSON, december(10, 10), open.discussion, reply),
        discussionDecidedEvent(
          PERSON,
          december(10, 11),
          open.discussion,
          suggestion,
          'revised',
          'my mother',
        ),
      ]),
    ).discussions;
    const quoting = (relation: string) => () =>
      discussionComment(
        planner(),
        state,
        open.discussion,
        {
          text: '',
          suggestions: [
            {
              block: 'b1',
              tag: 'person',
              values: { name: 'Mom', relation },
              quotes: { relation },
              confidence: 0.9,
            },
          ],
        },
        newId,
      );
    expect(quoting('Nov 26')).not.toThrow();
    expect(quoting('My Mother')).not.toThrow();
    expect(quoting('my aunt')).toThrow(/or in anything the person wrote/);
  });

  it('refuses a schema whose id exists or whose prompt uses an unknown variable', () => {
    expect(() => checkSchema(EMPTY_DISCUSSIONS, STARTER_SCHEMA)).toThrow(/v0 exists/);
    const prompt = { name: 'p', description: '', template: 'About {mood}' };
    expect(() =>
      checkSchema(EMPTY_DISCUSSIONS, { ...STARTER_SCHEMA, id: 'v1', prompts: [prompt] }),
    ).toThrow(/uses \{mood\}/);
  });
});

describe('numbers (INV-PLN-020)', () => {
  it('numbers discussions in the order they opened, and a number never changes', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5 }), { maxLength: 12 }), (picks) => {
        const ids = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5'];
        const events = picks.map((pick, index) =>
          discussionOpenedEvent(AGENT, december(10, index % 24), {
            ...opening(),
            discussion: ids[pick] ?? 'd0',
          }),
        );
        const firstSeen = [...new Set(picks)].map((pick) => ids[pick]);
        const { discussions } = project(logOf(events));
        firstSeen.forEach((id, index) => {
          expect(discussions.discussions[id ?? '']?.number).toBe(index + 1);
          expect(findDiscussion(discussions, String(index + 1))?.id).toBe(id);
        });
        const prefix = project(logOf(events.slice(0, Math.ceil(events.length / 2)))).discussions;
        Object.values(prefix.discussions).forEach(({ id, number }) => {
          expect(discussions.discussions[id]?.number).toBe(number);
        });
      }),
    );
  });

  it('finds a discussion by number or id, and nothing for either that is not there', () => {
    const open = opening();
    const { discussions } = project(logOf([discussionOpenedEvent(AGENT, december(10), open)]));
    expect(findDiscussion(discussions, '1')?.id).toBe(open.discussion);
    expect(findDiscussion(discussions, open.discussion)?.number).toBe(1);
    expect(findDiscussion(discussions, '2')).toBeUndefined();
    expect(findDiscussion(discussions, 'nope')).toBeUndefined();
  });
});

describe('a revision', () => {
  it('carries the person’s words, which the event schema requires', () => {
    const open = opening();
    const suggestion = open.comment.suggestions[0]?.id ?? '';
    const revised = discussionDecidedEvent(
      PERSON,
      december(11),
      open.discussion,
      suggestion,
      'revised',
      'My mother, and my aunt too',
    );
    const { discussions } = project(
      logOf([discussionOpenedEvent(AGENT, december(10), open), revised]),
    );
    const discussion = discussions.discussions[open.discussion];
    expect(discussion && latestDecision(discussion, suggestion)).toMatchObject({
      kind: 'revised',
      words: 'My mother, and my aunt too',
    });
    const bare = discussionDecidedEvent(
      PERSON,
      december(11),
      open.discussion,
      suggestion,
      'revised',
    );
    expect(() => parsePlannerEvent({ ...bare, step: 1 })).toThrow(/carries the person/);
  });
});

describe('a withdrawn schema (INV-PLN-023)', () => {
  const proposal = {
    ...STARTER_SCHEMA,
    id: 'v1',
    parent: STARTER_SCHEMA.id,
    note: 'Without places.',
    tags: STARTER_SCHEMA.tags.slice(1),
  };
  const OTHER = { actor: 'agent:coach', because: 'A test.' };
  const defined = schemaDefinedEvent(AGENT, december(10), proposal);
  const stateAfter = (events: readonly NewEvent[]) => project(logOf(events)).discussions;
  const openWith = (state: typeof EMPTY_DISCUSSIONS) =>
    discussionOpening(
      planner(),
      state,
      { blocks: ['b1'], text: 'Who is it for?', suggestions: [], schema: proposal.id },
      newId,
    );
  const openedWith = (state: typeof EMPTY_DISCUSSIONS) =>
    discussionOpenedEvent(AGENT, december(11), openWith(state));

  it('is never in use, never proposed and never read with, whatever comes after', () => {
    const steps = ['withdraw-own', 'withdraw-other', 'withdraw-person', 'choose', 'open'] as const;
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...steps), { maxLength: 6 }), (picks) => {
        const events = picks.reduce<readonly NewEvent[]>(
          (done, pick, index) => {
            const at = december(11, index);
            const state = stateAfter(done);
            switch (pick) {
              case 'withdraw-own': {
                return [...done, schemaWithdrawnEvent(AGENT, at, proposal.id)];
              }
              case 'withdraw-other': {
                return [...done, schemaWithdrawnEvent(OTHER, at, proposal.id)];
              }
              case 'withdraw-person': {
                return [...done, schemaWithdrawnEvent(PERSON, at, proposal.id)];
              }
              case 'choose': {
                return [...done, schemaChosenEvent(PERSON, at, proposal.id)];
              }
              case 'open': {
                if (state.schemas[proposal.id]?.withdrawn !== undefined) {
                  expect(() => openWith(state)).toThrow(/was withdrawn/);
                  return done;
                }
                return [...done, openedWith(state)];
              }
            }
          },
          [defined],
        );
        const state = stateAfter(events);
        if (state.schemas[proposal.id]?.withdrawn === undefined) return;
        expect(schemaInUse(state).id).not.toBe(proposal.id);
        expect(proposedSchema(state)).toBeUndefined();
        expect(Object.values(state.discussions).every(({ schema }) => schema !== proposal.id)).toBe(
          true,
        );
      }),
    );
  });

  it('can be withdrawn by the agent that defined it or by the person, and by no one else', () => {
    const state = stateAfter([defined]);
    expect(withdrawRefusal(state, proposal.id, AGENT.actor)).toBeUndefined();
    expect(withdrawRefusal(state, proposal.id, PERSON.actor)).toBeUndefined();
    expect(withdrawRefusal(state, proposal.id, OTHER.actor)).toMatch(/defined by agent:claude/);
    expect(withdrawRefusal(state, STARTER_SCHEMA.id, PERSON.actor)).toMatch(/starter/);
    const chosen = stateAfter([defined, schemaChosenEvent(PERSON, december(11), proposal.id)]);
    expect(withdrawRefusal(chosen, proposal.id, AGENT.actor)).toMatch(/in use/);
    const read = stateAfter([defined, openedWith(state)]);
    expect(withdrawRefusal(read, proposal.id, AGENT.actor)).toMatch(/Discussion 1 reads with/);
  });
});
