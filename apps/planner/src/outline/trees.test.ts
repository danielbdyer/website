// Tests for the trees the person has, ready to place (trees.ts), and placing them from the relay.

import { describe, expect, it } from 'vitest';
import { parseDocument } from '../agent/blocks';
import { applyDiscussionChange } from '../discussion/changes';
import { AGENT, december, logOf, newId, planner } from '../discussion/fixtures';
import { EMPTY_DISCUSSIONS, suggestionsOf } from '../discussion/fold';
import { POINT_TEXT } from '../discussion/packet';
import { renderNewBlocks } from '../discussion/read';
import type { PointInput } from '../discussion/tree';
import { provenanceOf } from '../fabric/provenance';
import { authored, discussionDecidedEvent, seededEvent, type NewEvent } from '../log/events';
import { project } from '../log/project';
import { relayWrites } from '../relay/relay';
import { countPlaced } from './place';
import { outlineTrees } from './trees';

const plain = (text: string, more: Partial<PointInput> = {}): PointInput => ({
  values: { [POINT_TEXT]: text },
  confidence: 0.8,
  ...more,
});

const proposal = applyDiscussionChange(
  planner(),
  EMPTY_DISCUSSIONS,
  {
    kind: 'propose-tree',
    input: {
      points: [
        {
          tag: 'thread',
          values: { name: 'Calling Mom', state: 'alive' },
          quotes: { name: 'Call Mom' },
          confidence: 0.9,
        },
        plain('Jaw tightens', { quotes: { text: 'jaw tighten' }, parent: 'Calling Mom' }),
        plain('In the standup', { parent: 'Jaw tightens' }),
      ],
    },
  },
  AGENT,
  december(10),
  newId,
);

/** The person accepts every point, an hour apart. */
const acceptAll = (events: readonly NewEvent[]): readonly NewEvent[] => {
  const state = project(
    logOf([seededEvent(authored, december(9), planner()), ...events]),
  ).discussions;
  const [discussion] = Object.values(state.discussions);
  return (discussion === undefined ? [] : suggestionsOf(discussion)).map(({ id }, index) =>
    discussionDecidedEvent(authored, december(11, index + 1), discussion?.id ?? '', id, 'accepted'),
  );
};

const accepted = [
  seededEvent(authored, december(9), planner()),
  ...proposal.events,
  ...acceptAll(proposal.events),
];

describe('the trees the person has, ready to place', () => {
  it('gives each point its name, its tag, its other values, its discussion and its source blocks', () => {
    const { discussions, document } = project(logOf(accepted));
    const [tree] = outlineTrees(discussions, parseDocument(document));
    const [discussion] = Object.values(discussions.discussions);
    expect(tree?.point).toMatchObject({
      name: 'Calling Mom',
      tag: 'thread',
      values: { state: 'alive' },
      ref: { discussion: discussion?.id, quoted: ['b1'] },
    });
    const [jaw] = tree?.children ?? [];
    expect(jaw?.point).toMatchObject({ name: 'Jaw tightens', values: {}, ref: { quoted: ['b2'] } });
    expect(jaw?.kind === 'point' && jaw.children.map(({ point }) => point.name)).toEqual([
      'In the standup',
    ]);
  });
});

describe('placing from the relay', () => {
  it('writes the trees as the person, in one event, and then has nothing new to place', () => {
    const writings = relayWrites(project(logOf(accepted)), { kind: 'place' }, december(12), newId);
    expect(writings.map(({ said }) => said)).toEqual([
      'place 1 tree: 3 new points, 0 new references',
    ]);
    const events = writings.flatMap((writing) => writing.events);
    expect(events.map(({ actor }) => actor)).toEqual([authored.actor]);
    const after = project(logOf([...accepted, ...events]));
    const doc = parseDocument(after.document);
    expect(countPlaced(doc)).toEqual({ points: 3, references: 0 });
    expect(doc.lists?.at(-1)?.name).toBe('Calling Mom');
    const again = relayWrites(after, { kind: 'place' }, december(13), newId);
    expect(again).toEqual([{ said: 'place: nothing new in 1 tree', events: [] }]);
  });

  it('leaves placed points out of the blocks no discussion is about yet', () => {
    const writings = relayWrites(project(logOf(accepted)), { kind: 'place' }, december(12), newId);
    const log = logOf([...accepted, ...writings.flatMap(({ events }) => events)]);
    const { document, discussions } = project(log);
    const text = renderNewBlocks(document, provenanceOf(log), discussions);
    expect(text).not.toMatch(/Calling Mom|Jaw tightens|In the standup/);
  });
});
