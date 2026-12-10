// Tests for trees of points (tree.ts): cutting a tree into packets (INV-PLN-021), proposing a tree in
// one call, and reading the trees the person has.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { discussionDecidedEvent, type NewEvent } from '../log/events';
import { applyDiscussionChange } from './changes';
import { AGENT, december, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS, suggestionsOf, withDiscussionEvents } from './fold';
import { POINT_TEXT } from './packet';
import { STARTER_SCHEMA } from './starter';
import {
  cutTree,
  pointsIn,
  renderTrees,
  treeComments,
  treesOf,
  type Branch,
  type PointInput,
} from './tree';
import type { DecisionKind, DiscussionState } from './types';

/** Numbers a tree's points from the top, each before the points under it, starting at `start`. */
const numberPoints = (
  branches: readonly Branch<unknown>[],
  start = 0,
): { readonly branches: readonly Branch<number>[]; readonly next: number } =>
  branches.reduce<{ readonly branches: readonly Branch<number>[]; readonly next: number }>(
    (done, branch) => {
      const inner = numberPoints(branch.branches, done.next + 1);
      return {
        branches: [...done.branches, { point: done.next, branches: inner.branches }],
        next: inner.next,
      };
    },
    { branches: [], next: start },
  );

const everyBranch = <T>(branches: readonly Branch<T>[]): readonly Branch<T>[] =>
  branches.flatMap((branch) => [branch, ...everyBranch(branch.branches)]);

const { forest } = fc.letrec<{ branch: Branch<null>; forest: readonly Branch<null>[] }>((tie) => ({
  branch: fc.record({
    point: fc.constant(null),
    branches: fc.oneof(
      { depthSize: 'small' },
      fc.constant([]),
      fc.array(tie('branch'), { maxLength: 4 }),
    ),
  }),
  forest: fc.array(tie('branch'), { minLength: 1, maxLength: 5 }),
}));

describe('a tree is cut into packets (INV-PLN-021)', () => {
  it('for any tree, packets of at most the size, in the tree’s order, each branch that fits in one', () => {
    fc.assert(
      fc.property(forest, fc.integer({ min: 1, max: 6 }), (shape, size) => {
        const { branches } = numberPoints(shape);
        const packets = cutTree(branches, size);
        expect(packets.every((packet) => packet.length > 0 && packet.length <= size)).toBe(true);
        expect(packets.flat()).toEqual(branches.flatMap(pointsIn));
        const packetOf = (point: number) => packets.findIndex((packet) => packet.includes(point));
        everyBranch(branches)
          .filter((branch) => pointsIn(branch).length <= size)
          .forEach((branch) => {
            const where = new Set(pointsIn(branch).map(packetOf));
            expect(where.size).toBe(1);
          });
      }),
      { numRuns: 300 },
    );
  });

  it('puts a large branch’s top point first, with as many of its branches as fit', () => {
    const leaf = (point: number): Branch<number> => ({ point, branches: [] });
    const top = { point: 0, branches: [1, 2, 3, 4, 5, 6].map(leaf) };
    expect(cutTree([top], 5)).toEqual([
      [0, 1, 2, 3, 4],
      [5, 6],
    ]);
  });
});

const plain = (text: string, more: Partial<PointInput> = {}): PointInput => ({
  values: { [POINT_TEXT]: text },
  confidence: 0.8,
  ...more,
});

const callingMom: PointInput = {
  tag: 'thread',
  values: { name: 'Calling Mom' },
  quotes: { name: 'Call Mom' },
  confidence: 0.9,
};

describe('a tree an agent proposes', () => {
  it('finds each point’s block from its first quote, and gives an unquoted point its parent’s', () => {
    const [comment] = treeComments(
      planner(),
      STARTER_SCHEMA,
      [],
      [
        callingMom,
        plain('My jaw tightens', { quotes: { text: 'jaw tighten' }, parent: 'Calling Mom' }),
        plain('After lunch', { parent: 'Calling Mom' }),
      ],
    );
    expect(comment?.suggestions.map(({ block, parent }) => [block, parent])).toEqual([
      ['b1', undefined],
      ['b2', 'Calling Mom'],
      ['b1', 'Calling Mom'],
    ]);
  });

  it('refuses words found in more than one block, a name used twice and points under each other', () => {
    const tree = (points: readonly PointInput[]) => () =>
      treeComments(planner(), STARTER_SCHEMA, [], points);
    expect(tree([plain('The', { quotes: { text: 'the' } })])).toThrow(
      /The words "the" are in more than one block \(b1, b2, b3\)\. Quote more of the words/,
    );
    expect(tree([plain('Walks', { block: 'b3' }), plain('walks', { block: 'b3' })])).toThrow(
      /Two points in the tree are named "walks"/,
    );
    expect(
      tree([
        plain('Walks', { block: 'b3', parent: 'Water' }),
        plain('Water', { block: 'b3', parent: 'Walks' }),
      ]),
    ).toThrow(/Some points sit under each other/);
  });
});

const propose = (points: readonly PointInput[], state = EMPTY_DISCUSSIONS, discussion?: string) =>
  applyDiscussionChange(
    planner(),
    state,
    {
      kind: 'propose-tree',
      input: { points, ...(discussion === undefined ? {} : { discussion }) },
    },
    AGENT,
    december(10),
    newId,
  );

const sevenPoints = [
  { ...callingMom, block: 'b1' },
  ...['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((name) =>
    plain(name, { parent: 'Calling Mom' }),
  ),
];

describe('proposing a tree', () => {
  it('writes one comment for each packet, and returns each packet as the person will see it', () => {
    const { events, summary } = propose(sevenPoints);
    expect(events.map(({ kind }) => kind)).toEqual(['discussion.opened', 'discussion.commented']);
    expect(summary).toMatch(
      /^Opened discussion 1 \(id \S+\) with a tree of 7 points in 2 packets\. The person can answer them in any order\.\n/,
    );
    expect(summary).toContain(
      'Packet 1.2:\nb1: Call Mom about the cello\n¹ Point, 80%, under Calling Mom: Five (inferred)',
    );
    const state = withDiscussionEvents(EMPTY_DISCUSSIONS, events);
    expect(
      Object.values(state.discussions)[0]?.comments.map(({ suggestions }) => suggestions.length),
    ).toEqual([5, 2]);
  });

  it('adds a tree to a discussion by its number, under a point an earlier packet holds', () => {
    const first = withDiscussionEvents(EMPTY_DISCUSSIONS, propose(sevenPoints).events);
    const { events, summary } = propose([plain('Seven', { parent: 'One' })], first, '1');
    expect(events.map(({ kind }) => kind)).toEqual(['discussion.commented']);
    expect(summary).toMatch(/^Added to discussion 1 with a tree of 1 point in 1 packet\./);
    expect(() => propose([plain('Eight', { parent: 'Nobody' })], first, '1')).toThrow(
      /No point is named "Nobody"/,
    );
  });
});

/** Writes the person's decisions on the points of discussion `number`, by name, an hour apart on
 *  `day` of December. A name names the newest point that has it. */
const decide = (
  state: DiscussionState,
  decisions: readonly (readonly [string, DecisionKind])[],
  number = 1,
  day = 11 + number,
): DiscussionState => {
  const discussion = Object.values(state.discussions).find((one) => one.number === number);
  if (discussion === undefined) return state;
  const idOf = (name: string) =>
    suggestionsOf(discussion).findLast(
      ({ values }) => values[POINT_TEXT] === name || values.name === name,
    )?.id ?? '';
  const events: readonly NewEvent[] = decisions.map(([name, kind], index) =>
    discussionDecidedEvent(PERSON, december(day, index + 1), discussion.id, idOf(name), kind),
  );
  return withDiscussionEvents(state, events);
};

const threeDeep = withDiscussionEvents(
  EMPTY_DISCUSSIONS,
  propose([
    { ...callingMom, block: 'b1' },
    plain('Jaw tightens', { parent: 'Calling Mom' }),
    plain('In the standup', { parent: 'Jaw tightens' }),
  ]).events,
);

describe('the trees the person has', () => {
  it('shows each tree as a page named for its top point, with the points under it', () => {
    const state = decide(threeDeep, [
      ['Calling Mom', 'accepted'],
      ['Jaw tightens', 'accepted'],
      ['In the standup', 'accepted'],
    ]);
    expect(renderTrees(state)).toBe(
      ['## Calling Mom #thread', '- Jaw tightens', '  - In the standup'].join('\n'),
    );
  });

  it('puts a point whose parent was declined under the nearest point above it the person has', () => {
    const state = decide(threeDeep, [
      ['Calling Mom', 'accepted'],
      ['Jaw tightens', 'declined'],
      ['In the standup', 'accepted'],
    ]);
    expect(renderTrees(state)).toBe(['## Calling Mom #thread', '- In the standup'].join('\n'));
  });

  it('lists a point under nothing the person has yet, and has no tree until it does', () => {
    const state = decide(threeDeep, [['In the standup', 'accepted']]);
    expect(treesOf(state).trees).toEqual([]);
    expect(renderTrees(state)).toBe(
      'Under a point the person doesn’t have yet:\n- In the standup (under Jaw tightens)',
    );
    expect(renderTrees(EMPTY_DISCUSSIONS)).toMatch(/^No trees yet\./);
  });

  it('moves a point the person has when they accept an update that names a parent', () => {
    const mom = decide(threeDeep, [['Calling Mom', 'accepted']]);
    const walks = decide(
      withDiscussionEvents(mom, propose([plain('Walks', { block: 'b3' })], mom).events),
      [['Walks', 'accepted']],
      2,
    );
    expect(renderTrees(walks)).toMatch(/^No trees yet\./);
    const moved = decide(
      withDiscussionEvents(
        walks,
        propose([plain('Walks', { parent: 'Calling Mom' })], walks, '2').events,
      ),
      [['Walks', 'accepted']],
      2,
    );
    expect(renderTrees(moved)).toBe(['## Calling Mom #thread', '- Walks'].join('\n'));
  });

  const allThree = decide(threeDeep, [
    ['Calling Mom', 'accepted'],
    ['Jaw tightens', 'accepted'],
    ['In the standup', 'accepted'],
  ]);

  it('keeps a point where it was placed when an update gives no parent', () => {
    const updated = decide(
      withDiscussionEvents(allThree, propose([plain('Jaw tightens')], allThree, '1').events),
      [['Jaw tightens', 'accepted']],
      1,
      20,
    );
    expect(renderTrees(updated)).toBe(renderTrees(allThree));
  });

  it('moves a branch to the top, with the points under it, when the person accepts parent null', () => {
    const proposed = propose([plain('Jaw tightens', { parent: null })], allThree, '1');
    expect(proposed.summary).toContain('Point, 80%, to the top, updates what you have ✓');
    const moved = decide(
      withDiscussionEvents(allThree, proposed.events),
      [['Jaw tightens', 'accepted']],
      1,
      20,
    );
    expect(renderTrees(moved)).toBe(
      [
        '## Calling Mom #thread',
        '- ↗ Jaw tightens (lives at the top)',
        '',
        '## Jaw tightens',
        '- In the standup',
      ].join('\n'),
    );
  });

  it('leaves a reference where a point moved from, and a move back there takes it away', () => {
    const under = (parent: string, state: DiscussionState, day: number) =>
      decide(
        withDiscussionEvents(
          state,
          propose([plain('In the standup', { parent })], state, '1').events,
        ),
        [['In the standup', 'accepted']],
        1,
        day,
      );
    const moved = under('Calling Mom', allThree, 20);
    expect(renderTrees(moved)).toBe(
      [
        '## Calling Mom #thread',
        '- Jaw tightens',
        '  - ↗ In the standup (lives under Calling Mom)',
        '- In the standup',
      ].join('\n'),
    );
    expect(renderTrees(under('Jaw tightens', moved, 21))).toBe(
      [
        '## Calling Mom #thread',
        '- Jaw tightens',
        '  - In the standup',
        '- ↗ In the standup (lives under Jaw tightens)',
      ].join('\n'),
    );
  });
});
