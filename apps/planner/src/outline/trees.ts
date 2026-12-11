// The trees the person has, ready to place (EPIC.md Phase 4, "Sources and the outline"). Each point
// gets its name, its tag, its values other than its name, and where it came from: its discussion and
// the source blocks its words were quoted from. Pure.

import { everyBlock, plainText, type PlannerDocument } from '../agent/blocks';
import type { Entity } from '../discussion/entities';
import { findSchema, suggestionsOf } from '../discussion/fold';
import { findQuote, nameFieldIn } from '../discussion/packet';
import { treesOf, type TreeNode } from '../discussion/tree';
import type { DiscussionState } from '../discussion/types';
import {
  isPlacedPoint,
  REFERENCE_LINE,
  type OutlineNode,
  type OutlinePoint,
  type OutlineTree,
} from './place';

interface BlockText {
  readonly id: string;
  readonly text: string;
}

/** Returns the blocks a quote can come from: every block but placed points and references, which
 *  repeat the names of points. */
const quotableBlocks = (doc: PlannerDocument): readonly BlockText[] =>
  everyBlock(doc).flatMap(({ block }) =>
    isPlacedPoint(block) || block.type === REFERENCE_LINE
      ? []
      : [{ id: block.id, text: plainText(block) }],
  );

/** Returns the block a quote's words are in: the one block that holds them, or the point's own
 *  block among several. */
const quoteBlock = (
  quote: string,
  own: string,
  blocks: readonly BlockText[],
): readonly string[] => {
  const holding = blocks.filter(({ text }) => findQuote(text, quote) !== undefined);
  if (holding.length === 1) return holding.map(({ id }) => id);
  return holding.some(({ id }) => id === own) ? [own] : [];
};

const discussionOf = (state: DiscussionState, suggestion: string): string =>
  Object.values(state.discussions).find((discussion) =>
    suggestionsOf(discussion).some(({ id }) => id === suggestion),
  )?.id ?? '';

const outlinePoint =
  (state: DiscussionState, blocks: readonly BlockText[]) =>
  (entity: Entity): OutlinePoint => {
    const { suggestion } = entity;
    const nameField = nameFieldIn(findSchema(state, entity.schema), suggestion);
    const quoted = Object.values(suggestion.quotes ?? {}).flatMap((quote) =>
      quoteBlock(quote, suggestion.block, blocks),
    );
    return {
      name: entity.name ?? '',
      tag: suggestion.tag,
      values: Object.fromEntries(
        Object.entries(suggestion.values).filter(([field]) => field !== nameField),
      ),
      ref: {
        id: suggestion.id,
        discussion: discussionOf(state, suggestion.id),
        quoted: [...new Set([suggestion.block, ...quoted])],
      },
    };
  };

const outlineNode =
  (toPoint: (entity: Entity) => OutlinePoint) =>
  (node: TreeNode): OutlineNode =>
    node.kind === 'reference'
      ? { kind: 'reference', point: toPoint(node.entity) }
      : {
          kind: 'point',
          point: toPoint(node.entity),
          children: node.children.map(outlineNode(toPoint)),
        };

/** Returns the trees the person has, each point with what placing writes for it. */
export const outlineTrees = (
  state: DiscussionState,
  doc: PlannerDocument,
): readonly OutlineTree[] => {
  const toPoint = outlinePoint(state, quotableBlocks(doc));
  return treesOf(state).trees.map((tree) => ({
    kind: 'point',
    point: toPoint(tree.entity),
    children: tree.children.map(outlineNode(toPoint)),
  }));
};
