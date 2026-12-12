// Tests for links by id (links.ts): a link field's names become the ids of what they name.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { discussionDecidedEvent, discussionOpenedEvent } from '../log/events';
import { applyDiscussionChange } from './changes';
import { discussionComment, discussionOpening, type SuggestionInput } from './check';
import { AGENT, december, newId, PERSON, planner } from './fixtures';
import { acceptedEntities } from './entities';
import { EMPTY_DISCUSSIONS, withDiscussionEvents } from './fold';
import { linksIn } from './links';
import { nameKey } from './packet';
import type { DiscussionState, Link, NewComment } from './types';

const feeds = { name: 'feeds', description: 'What it feeds.', kind: 'link' as const };

/** The discussions after an agent adds a link field, feeds, to the thread tag. */
const withFeeds = withDiscussionEvents(
  EMPTY_DISCUSSIONS,
  applyDiscussionChange(
    planner(),
    EMPTY_DISCUSSIONS,
    {
      kind: 'add-to-schema',
      additions: {
        id: 'v1',
        note: 'Adds feeds.',
        tags: [{ name: 'thread', fields: [feeds] }],
        prompts: [],
      },
    },
    AGENT,
    december(9),
    newId,
  ).events,
);

/** A planner whose goals are named `goals`, with ids g0, g1 and so on. */
const plannerWithGoals = (goals: readonly string[] = ['Run far']) => ({
  ...planner(),
  lists: [
    ...planner().lists,
    {
      id: 'g',
      name: 'Goals',
      kind: 'doc',
      items: goals.map((text, index) => ({ id: `g${String(index)}`, type: 'goal', text })),
    },
  ],
});

const thread = (name: string, links?: string | readonly string[]): SuggestionInput => ({
  block: 'b3',
  tag: 'thread',
  values: { name, ...(links === undefined || links.length === 0 ? {} : { feeds: links }) },
  confidence: 0.7,
});

const open = (
  suggestions: readonly SuggestionInput[],
  state = withFeeds,
  document = plannerWithGoals(),
) => discussionOpening(document, state, { blocks: ['b3'], text: '', suggestions }, newId);

/** Returns the id of the part of `comment` named `name`. */
const idOf = (comment: NewComment, name: string): string =>
  comment.suggestions.find(({ values }) => values.name === name)?.id ?? '';

/** Returns the links of the part of `comment` named `name`. */
const feedsOf = (comment: NewComment, name: string): readonly Link[] =>
  linksIn(comment.suggestions.find(({ values }) => values.name === name)?.values.feeds ?? '');

/** The discussions after the person accepts a thread named Walks. */
const acceptedWalks = (): DiscussionState => {
  const opening = open([thread('Walks')]);
  return withDiscussionEvents(withFeeds, [
    discussionOpenedEvent(AGENT, december(10), opening),
    discussionDecidedEvent(
      PERSON,
      december(10, 12),
      opening.discussion,
      idOf(opening.comment, 'Walks'),
      'accepted',
    ),
  ]);
};

describe('a link field', () => {
  it('keeps a name that holds a comma whole, as one link', () => {
    const { comment } = open([
      thread('Rest, and slow mornings'),
      thread('Work', 'Rest, and slow mornings'),
    ]);
    expect(feedsOf(comment, 'Work')).toEqual([
      { id: idOf(comment, 'Rest, and slow mornings'), name: 'Rest, and slow mornings' },
    ]);
  });

  it('refuses a name that matches nothing, and lists names that share a word with it', () => {
    expect(() => open([thread('Walk by the water'), thread('Work', ['Water walks'])])).toThrow(
      /Nothing is named "Water walks"\..* Names that share a word with it: Walk by the water #thread\./,
    );
  });

  it('links to a goal by its name or its id', () => {
    const { comment } = open([thread('Work', ['Run far', 'g0'])]);
    expect(feedsOf(comment, 'Work')).toEqual([
      { id: 'g0', name: 'Run far' },
      { id: 'g0', name: 'Run far' },
    ]);
  });

  it('refuses a name that two things have, and takes it with a tag or an id', () => {
    expect(() => open([thread('Run far'), thread('Work', ['Run far'])])).toThrow(
      /"Run far" names more than one thing: Run far \(id g0\), Run far #thread \(id \S+\)\. Write the name with its tag, such as "Run far", or give the id\./,
    );
    const { comment } = open([thread('Run far'), thread('Work', ['Run far #thread', 'g0'])]);
    expect(feedsOf(comment, 'Work').map(({ id }) => id)).toEqual([idOf(comment, 'Run far'), 'g0']);
  });

  it('links to what the person has by its id, even beside an update with the same name', () => {
    const state = acceptedWalks();
    const accepted = acceptedEntities(state).find(({ name }) => name === 'Walks')?.suggestion.id;
    const { comment } = open([thread('walks'), thread('Work', ['Walks'])], state);
    expect(feedsOf(comment, 'Work')).toEqual([{ id: accepted, name: 'Walks' }]);
  });

  it('links to an open part of the discussion, and not to a declined one', () => {
    const opening = open([thread('Walks')]);
    const walks = idOf(opening.comment, 'Walks');
    const state = withDiscussionEvents(withFeeds, [
      discussionOpenedEvent(AGENT, december(10), opening),
    ]);
    const add = (at: DiscussionState) =>
      discussionComment(
        plannerWithGoals(),
        at,
        '1',
        { text: '', suggestions: [thread('Work', ['Walks'])] },
        newId,
      ).comment;
    expect(feedsOf(add(state), 'Work')).toEqual([{ id: walks, name: 'Walks' }]);
    const declined = withDiscussionEvents(state, [
      discussionDecidedEvent(PERSON, december(11), opening.discussion, walks, 'declined'),
    ]);
    expect(() => add(declined)).toThrow(/Nothing is named "Walks"/);
  });

  it('refuses a list of names in a text field', () => {
    expect(() => open([{ ...thread('Work'), values: { name: ['Walks'] } }])).toThrow(
      /Field name of tag thread must be text\./,
    );
  });

  it('links between packets of one tree, forward and back', () => {
    const point = (name: string, links: readonly string[]) => ({
      block: 'b3',
      tag: 'thread',
      values: { name, ...(links.length === 0 ? {} : { feeds: links }) },
      confidence: 0.7,
      ...(name === 'Root' ? {} : { parent: 'Root' }),
    });
    const names = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
    const { events } = applyDiscussionChange(
      planner(),
      withFeeds,
      {
        kind: 'propose-tree',
        input: {
          points: [
            point('Root', []),
            ...names.map((name) => point(name, name === 'One' ? ['Six'] : ['One'])),
          ],
        },
      },
      AGENT,
      december(10),
      newId,
    );
    const [discussion] = Object.values(withDiscussionEvents(withFeeds, events).discussions);
    const comments = discussion?.comments ?? [];
    expect(comments).toHaveLength(2);
    const holding = (name: string): NewComment =>
      comments.find((comment) => idOf(comment, name) !== '') ?? {
        id: '',
        text: '',
        suggestions: [],
      };
    expect(holding('One')).not.toBe(holding('Six'));
    expect(feedsOf(holding('One'), 'One')).toEqual([
      { id: idOf(holding('Six'), 'Six'), name: 'Six' },
    ]);
    expect(feedsOf(holding('Six'), 'Six')).toEqual([
      { id: idOf(holding('One'), 'One'), name: 'One' },
    ]);
  });
});

const nameArbitrary = fc.stringMatching(/^[A-Za-z][A-Za-z ,;']{0,14}[A-Za-z]$/);

describe('links by id', () => {
  it('holds the id of a part or goal that exists when the packet is written (INV-PLN-024)', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(nameArbitrary, { minLength: 2, maxLength: 7, selector: nameKey }),
        fc.nat({ max: 3 }),
        fc.array(fc.array(fc.nat(), { maxLength: 3 }), { minLength: 5, maxLength: 5 }),
        (names, goalCount, picks) => {
          const goals = names.slice(0, Math.min(goalCount, names.length - 1));
          const parts = names.slice(goals.length).slice(0, 5);
          const targets = [...goals, ...parts];
          const linksFor = (index: number) =>
            (picks[index] ?? []).map((pick) => targets[pick % targets.length] ?? '');
          const { comment } = open(
            parts.map((name, index) => thread(name, linksFor(index))),
            withFeeds,
            plannerWithGoals(goals),
          );
          const nameOf = new Map([
            ...goals.map((name, index) => [`g${String(index)}`, name] as const),
            ...parts.map((name) => [idOf(comment, name), name] as const),
          ]);
          parts.forEach((name, index) => {
            const links = feedsOf(comment, name);
            expect(links).toHaveLength(linksFor(index).length);
            links.forEach((link, at) => {
              expect(nameOf.get(link.id)).toBe(link.name);
              expect(nameKey(link.name)).toBe(nameKey(linksFor(index)[at] ?? ''));
            });
          });
        },
      ),
    );
  });
});
