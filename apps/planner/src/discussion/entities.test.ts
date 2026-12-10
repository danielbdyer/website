// Tests for what the person has: accepted suggestions with their updates folded in (entities.ts).

import { describe, expect, it } from 'vitest';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  type DiscussionOpening,
  type NewEvent,
} from '../log/events';
import { project } from '../log/project';
import { discussionComment, discussionOpening, type SuggestionInput } from './check';
import { acceptedEntities } from './entities';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS, withDiscussionEvents } from './fold';

const mom: SuggestionInput = {
  block: 'b1',
  tag: 'person',
  values: { name: 'Mom', relation: 'mother' },
  quotes: { name: 'Mom', relation: 'Mom' },
  confidence: 0.9,
};
const open = discussionOpening(
  planner(),
  EMPTY_DISCUSSIONS,
  { blocks: ['b1'], text: '', suggestions: [mom] },
  newId,
);
const opened = discussionOpenedEvent(AGENT, december(10), open);
const accept = (suggestion: string, day: number): NewEvent =>
  discussionDecidedEvent(PERSON, december(day), open.discussion, suggestion, 'accepted');

/** The entities after the opening part is accepted and a follow-up with `follow` is sent, and
 *  accepted when `isAccepted`. */
const entitiesAfter = (follow: SuggestionInput, isAccepted = true) => {
  const first = open.comment.suggestions[0]?.id ?? '';
  const before = project(logOf([opened, accept(first, 10)])).discussions;
  const { comment } = discussionComment(
    planner(),
    before,
    '1',
    { text: '', suggestions: [follow] },
    newId,
  );
  const second = comment.suggestions[0]?.id ?? '';
  const events = [
    opened,
    accept(first, 10),
    discussionCommentedEvent(AGENT, december(11), open.discussion, comment),
    ...(isAccepted ? [accept(second, 12)] : []),
  ];
  return acceptedEntities(project(logOf(events)).discussions);
};

describe('what the person has', () => {
  it('folds an accepted update with the same tag and name into what they accepted before', () => {
    const entities = entitiesAfter({
      ...mom,
      values: { name: 'mom', relation: 'mother, a cellist' },
      quotes: {},
    });
    expect(entities).toHaveLength(1);
    expect(entities[0]?.suggestion.values).toEqual({ name: 'mom', relation: 'mother, a cellist' });
    expect(entities[0]?.suggestion.quotes).toEqual({});
  });

  it('keeps the values and quotes an update does not give', () => {
    const entities = entitiesAfter({ ...mom, values: { name: 'Mom' }, quotes: { name: 'Mom' } });
    expect(entities[0]?.suggestion.values).toEqual({ name: 'Mom', relation: 'mother' });
    expect(entities[0]?.suggestion.quotes).toEqual({ name: 'Mom', relation: 'Mom' });
  });

  it('changes nothing until the update is accepted, and keeps another name apart', () => {
    expect(
      entitiesAfter({ ...mom, values: { name: 'Mom', relation: 'aunt' } }, false),
    ).toHaveLength(1);
    expect(
      entitiesAfter({ ...mom, values: { name: 'Mom', relation: 'aunt' } }, false)[0]?.suggestion
        .values,
    ).toEqual({ name: 'Mom', relation: 'mother' });
    expect(entitiesAfter({ ...mom, values: { name: 'Dad' }, quotes: {} })).toHaveLength(2);
  });

  it('gives a plain point the tag of an update with its name, and moves a point to a new parent', () => {
    const opening: DiscussionOpening = {
      discussion: 'd2',
      schema: 'v0',
      anchors: [{ block: 'b1', quote: 'Call Mom about the cello' }],
      comment: {
        id: 'c1',
        text: '',
        suggestions: [
          { id: 's1', block: 'b1', values: { text: 'Mom' }, confidence: 0.6 },
          {
            id: 's2',
            block: 'b1',
            tag: 'person',
            values: { name: 'mom', relation: 'mother' },
            parent: 'Cello',
            confidence: 0.9,
          },
          { id: 's3', block: 'b1', values: { text: 'MOM' }, parent: 'Calls', confidence: 0.6 },
        ],
      },
    };
    const acceptance = (suggestion: string, hour: number): NewEvent =>
      discussionDecidedEvent(PERSON, december(12, hour), 'd2', suggestion, 'accepted');
    const entities = (...events: readonly NewEvent[]) =>
      acceptedEntities(
        withDiscussionEvents(EMPTY_DISCUSSIONS, [
          discussionOpenedEvent(AGENT, december(12), opening),
          ...events,
        ]),
      );
    expect(entities(acceptance('s1', 1), acceptance('s2', 2))).toMatchObject([
      {
        name: 'mom',
        suggestion: { id: 's1', tag: 'person', values: { name: 'mom', relation: 'mother' } },
      },
    ]);
    expect(entities(acceptance('s1', 1), acceptance('s2', 2), acceptance('s3', 3))).toMatchObject([
      { suggestion: { id: 's1', tag: 'person', parent: 'Calls' } },
    ]);
  });
});
