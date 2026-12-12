// Tests for questions about what the person has (query.ts).

import { describe, expect, it } from 'vitest';
import { discussionDecidedEvent, discussionOpenedEvent, type NewEvent } from '../log/events';
import { applyDiscussionChange } from './changes';
import { discussionOpening, type SuggestionInput } from './check';
import { AGENT, december, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS, withDiscussionEvents } from './fold';
import { renderQuery, type QueryRequest } from './query';
import { findRelated } from './related';
import type { DiscussionState } from './types';

/** A planner with a goal, g0, named Run far. */
const document = {
  ...planner(),
  lists: [
    ...planner().lists,
    { id: 'g', name: 'Goals', kind: 'doc', items: [{ id: 'g0', type: 'goal', text: 'Run far' }] },
  ],
};

/** The discussions after an agent adds a decision tag, and a link field, feeds, to the thread
 *  tag. */
const withTags = withDiscussionEvents(
  EMPTY_DISCUSSIONS,
  applyDiscussionChange(
    document,
    EMPTY_DISCUSSIONS,
    {
      kind: 'add-to-schema',
      additions: {
        id: 'v1',
        note: 'Adds decisions and feeds.',
        tags: [
          {
            name: 'decision',
            description: 'A choice the person is making.',
            fields: [
              { name: 'name', description: 'The choice.', kind: 'text' },
              { name: 'review', description: 'When to look at it again.', kind: 'date' },
              { name: 'reasons', description: 'What it rests on.', kind: 'text' },
            ],
          },
          {
            name: 'thread',
            fields: [{ name: 'feeds', description: 'What it feeds.', kind: 'link' }],
          },
        ],
        prompts: [],
      },
    },
    AGENT,
    december(9),
    newId,
  ).events,
);

const point = (
  tag: string,
  values: SuggestionInput['values'],
  parent?: string,
): SuggestionInput => ({
  block: 'b3',
  tag,
  values,
  confidence: 0.8,
  ...(parent === undefined ? {} : { parent }),
});

/** Opens a discussion with `suggestions` and has the person accept them all, on `day` of
 *  December. */
const acceptAll = (
  suggestions: readonly SuggestionInput[],
  state: DiscussionState = withTags,
  day = 10,
): DiscussionState => {
  const opening = discussionOpening(
    document,
    state,
    { blocks: ['b3'], text: '', suggestions },
    newId,
  );
  const events: readonly NewEvent[] = [
    discussionOpenedEvent(AGENT, december(day), opening),
    ...opening.comment.suggestions.map(({ id }, index) =>
      discussionDecidedEvent(PERSON, december(day, 10 + index), opening.discussion, id, 'accepted'),
    ),
  ];
  return withDiscussionEvents(state, events);
};

/** The person has: a thread Rest, a thread Walks under it that feeds Rest and the goal Run far,
 *  and two decisions under Walks, one up for review in January, whose reasons name Rest and a
 *  name nothing has. */
const have = (): DiscussionState => {
  const threads = acceptAll([
    point('thread', { name: 'Rest' }),
    point('thread', { name: 'Walks', feeds: ['Rest', 'Run far'] }, 'Rest'),
  ]);
  return acceptAll(
    [
      point(
        'decision',
        { name: 'Walk at noon', review: '2027-01-14', reasons: 'Rest, Light' },
        'Walks',
      ),
      point('decision', { name: 'Walk alone', review: '2027-02-02', reasons: 'Rest' }, 'Walks'),
    ],
    threads,
    11,
  );
};

const query = (request: QueryRequest, state = have()) => renderQuery(document, state, request);

/** Returns the names of the points a query lists. */
const namesListed = (text: string): readonly string[] =>
  [...text.matchAll(/^- (.+?)(?: #\S+)? \(id /gm)].map(([, name]) => name ?? '');

describe('a query', () => {
  it('lists every point with no conditions, in the order the person accepted them', () => {
    expect(namesListed(query({}))).toEqual(['Rest', 'Walks', 'Walk at noon', 'Walk alone']);
  });

  it('chooses points by tag, and by a range of dates or a month', () => {
    expect(namesListed(query({ tag: 'decision' }))).toEqual(['Walk at noon', 'Walk alone']);
    const january = {
      tag: 'decision',
      where: [{ field: 'review', from: '2027-01', to: '2027-01' }],
    };
    expect(namesListed(query(january))).toEqual(['Walk at noon']);
    expect(
      namesListed(query({ where: [{ field: 'review', from: '2027-01-15', to: '2027-12-31' }] })),
    ).toEqual(['Walk alone']);
  });

  it('chooses points by a value, by words in it, and by having a value', () => {
    expect(namesListed(query({ where: [{ field: 'name', is: 'walk ALONE' }] }))).toEqual([
      'Walk alone',
    ]);
    expect(namesListed(query({ where: [{ field: 'reasons', has: 'light' }] }))).toEqual([
      'Walk at noon',
    ]);
    expect(namesListed(query({ where: [{ field: 'feeds' }] }))).toEqual(['Walks']);
  });

  it('chooses points that link to a point or a goal, by a link field or by a name in text', () => {
    expect(namesListed(query({ linksTo: 'Rest' }))).toEqual([
      'Walks',
      'Walk at noon',
      'Walk alone',
    ]);
    expect(namesListed(query({ linksTo: 'g0' }))).toEqual(['Walks']);
    expect(
      namesListed(query({ tag: 'thread', where: [{ field: 'feeds', is: 'Run far' }] })),
    ).toEqual(['Walks']);
  });

  it('chooses points under a point, at any depth', () => {
    expect(namesListed(query({ under: 'Rest' }))).toEqual(['Walks', 'Walk at noon', 'Walk alone']);
    expect(
      namesListed(query({ under: 'Walks', where: [{ field: 'review', to: '2027-01' }] })),
    ).toEqual(['Walk at noon']);
  });

  it('shows a point’s parents, values, links both ways and names that match nothing', () => {
    const shown = query({ where: [{ field: 'name', is: 'Walk at noon' }] });
    expect(shown).toMatch(/^1 point match, in the order the person accepted them:\n/);
    expect(shown).toContain('  Under: Rest › Walks\n  Review: ');
    expect(shown).toMatch(/ {2}Links to: Rest #thread \(id \S+, through reasons\)/);
    expect(shown).toContain('  Matches nothing: "Light" in reasons');
    const walks = query({ tag: 'thread', where: [{ field: 'name', is: 'Walks' }] });
    expect(walks).toMatch(
      /Links to: Rest #thread \(id \S+, through feeds\); Run far \(goal g0, through feeds\)/,
    );
    expect(query({ tag: 'thread', where: [{ field: 'name', is: 'Rest' }] })).toMatch(
      /Linked from: Walks #thread \(id \S+, through feeds\); Walk at noon #decision \(id \S+, through reasons\); Walk alone #decision/,
    );
  });

  it('keeps to a limit, and says how many more match', () => {
    const shown = query({ limit: 2 });
    expect(namesListed(shown)).toEqual(['Rest', 'Walks']);
    expect(shown).toMatch(/^4 points match\. The first 2, in the order the person accepted them\./);
  });

  it('refuses a tag or field that does not exist, and a name that matches nothing', () => {
    expect(() => query({ tag: 'habit' })).toThrow(
      /No schema has a tag habit\. Tags in the schema in use: person, thread/,
    );
    expect(() => query({ tag: 'decision', where: [{ field: 'when' }] })).toThrow(
      /Tag decision has no field when\. Its fields: name, review, reasons\./,
    );
    expect(() => query({ linksTo: 'Ocean' })).toThrow(/Nothing is named "Ocean"/);
    expect(() => query({ under: 'Run far' })).toThrow(/Run far is a goal\. under names a point\./);
  });

  it('says when nothing matches', () => {
    expect(query({ tag: 'person' })).toMatch(/^No point the person has matches\./);
  });
});

describe('find_related, with links', () => {
  it('finds an accepted point by the names its link field holds', () => {
    const lines = findRelated(document, have(), { text: 'Run far' }).map(({ line }) => line);
    expect(
      lines.some((line) => line.startsWith('accepted suggestion') && line.includes('Walks')),
    ).toBe(true);
    expect(lines.join('\n')).not.toContain('[object Object]');
  });
});
