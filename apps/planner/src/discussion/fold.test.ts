// Tests for the discussion events and their fold (fold.ts, check.ts, src/log/events.ts).

import { describe, expect, it } from 'vitest';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  parsePlannerEvent,
  schemaChosenEvent,
  schemaDefinedEvent,
} from '../log/events';
import { project } from '../log/project';
import { checkSchema, discussionComment, discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS, latestDecision, proposedSchema, schemaInUse } from './fold';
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
          sentence:
            'This one is about your mom. Should I keep her in your planner as a person, your mother?',
          values: { name: 'Mom', relation: 'mother' },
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
          sentence:
            'This one is about your mom. Should I keep her in your planner as a person, your mother?',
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
          text: '',
          suggestions: [{ block, tag: 'question', sentence: 'This is a question.', values: {} }],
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
      discussionComment(state, open.discussion, { text: ' ', suggestions: [] }, newId),
    ).toThrow(/needs text or a suggestion/);
  });

  it('refuses a schema whose id exists or whose prompt uses an unknown variable', () => {
    expect(() => checkSchema(EMPTY_DISCUSSIONS, STARTER_SCHEMA)).toThrow(/v0 exists/);
    const prompt = { name: 'p', description: '', template: 'About {mood}' };
    expect(() =>
      checkSchema(EMPTY_DISCUSSIONS, { ...STARTER_SCHEMA, id: 'v1', prompts: [prompt] }),
    ).toThrow(/uses \{mood\}/);
  });
});
