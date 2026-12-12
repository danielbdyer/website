// Placing trees (EPIC.md Phase 4, "Sources and the outline"). The person places the trees they have
// into the outline. A tree becomes a doc page named for its top point. Each point under it becomes a
// bullet with its tag, its other values and `point`, which holds the point's id, its discussion and
// the source blocks it quotes. A reference becomes a line that opens the page where its point lives.
// Placing finds a point by its id anywhere in the planner and adds only what isn't there yet, at the
// end of the children of the point it sits under. It never removes or changes a block (INV-PLN-022).
// Pure.

import type { PointValue } from '../agent/blocks';
export type { PointValue } from '../agent/blocks';
import {
  escapeHtml,
  everyBlock,
  replaceBlockInDocument,
  type Block,
  type Page,
  type PlannerDocument,
  type PointRef,
} from '../agent/blocks';

export type { PointRef } from '../agent/blocks';

/** The type of a placed point's block. */
export const POINT_LINE = 'bullet';

/** The type of a line that opens the page where a point lives. */
export const REFERENCE_LINE = 'reference';

/** A point to place: its name, its tag, its values other than its name, and where it came from. */
export interface OutlinePoint {
  readonly name: string;
  readonly tag?: string | undefined;
  readonly values: Readonly<Record<string, PointValue>>;
  readonly ref: PointRef;
}

/** A point with what is under it: points, and references to points that live elsewhere. */
export interface OutlineTree {
  readonly kind: 'point';
  readonly point: OutlinePoint;
  readonly children: readonly OutlineNode[];
}

export interface OutlineReference {
  readonly kind: 'reference';
  readonly point: OutlinePoint;
}

export type OutlineNode = OutlineTree | OutlineReference;

/** Where the points under a placed point go: the page it is, or the block it is. */
type Target = { readonly page: string } | { readonly block: string };

/** The tag and the values a placed block or page carries, leaving out what is empty. */
const fieldsOf = (point: OutlinePoint) => ({
  ...(point.tag === undefined ? {} : { tag: point.tag }),
  ...(Object.keys(point.values).length === 0 ? {} : { values: point.values }),
});

const pointBlock = (point: OutlinePoint, id: string): Block => ({
  id,
  type: POINT_LINE,
  text: escapeHtml(point.name),
  ...fieldsOf(point),
  point: point.ref,
});

const referenceBlock = (point: OutlinePoint, id: string): Block => ({
  id,
  type: REFERENCE_LINE,
  text: escapeHtml(point.name),
  point: point.ref,
});

const pointPage = (point: OutlinePoint, id: string): Page => ({
  id,
  name: point.name,
  kind: 'doc',
  items: [],
  ...fieldsOf(point),
  point: point.ref,
});

/** Says whether a block is a placed point, as opposed to a reference to one. */
export const isPlacedPoint = (block: Block): boolean =>
  block.type !== REFERENCE_LINE && block.point !== undefined;

const holdsPoint = (blocks: readonly Block[], id: string): boolean =>
  blocks.some(
    (block) =>
      (isPlacedPoint(block) && block.point?.id === id) || holdsPoint(block.children ?? [], id),
  );

/** Returns the page where a point lives: the page it is, or the page that holds its block. */
export const pageHoldingPoint = (doc: PlannerDocument, id: string): Page | undefined =>
  (doc.lists ?? []).find((page) => page.point?.id === id) ??
  (doc.lists ?? []).find((page) => holdsPoint(page.items ?? [], id));

/** Returns where the points under a point go, or undefined when the point isn't placed. */
const targetOf = (doc: PlannerDocument, id: string): Target | undefined => {
  const page = (doc.lists ?? []).find((one) => one.point?.id === id);
  if (page !== undefined) return { page: page.id };
  const placed = everyBlock(doc).find(
    ({ block }) => isPlacedPoint(block) && block.point?.id === id,
  );
  return placed === undefined ? undefined : { block: placed.block.id };
};

const childrenAt = (doc: PlannerDocument, target: Target): readonly Block[] =>
  'page' in target
    ? ((doc.lists ?? []).find((page) => page.id === target.page)?.items ?? [])
    : (everyBlock(doc).find(({ block }) => block.id === target.block)?.block.children ?? []);

const holdsReference = (blocks: readonly Block[], id: string): boolean =>
  blocks.some(
    (block) =>
      (block.type === REFERENCE_LINE && block.point?.id === id) ||
      holdsReference(block.children ?? [], id),
  );

/** Adds a block at the end of a target's children. */
const append = (doc: PlannerDocument, target: Target, block: Block): PlannerDocument =>
  'page' in target
    ? {
        ...doc,
        lists: (doc.lists ?? []).map((page) =>
          page.id === target.page ? { ...page, items: [...(page.items ?? []), block] } : page,
        ),
      }
    : replaceBlockInDocument(doc, target.block, (parent) => [
        { ...parent, children: [...(parent.children ?? []), block] },
      ]);

/** Places a node under a target: a reference the target doesn't hold yet, or a point that isn't
 *  placed yet. The points under a point go under it wherever it is. */
const placeNode =
  (target: Target, newId: () => string) =>
  (doc: PlannerDocument, node: OutlineNode): PlannerDocument => {
    const { id } = node.point.ref;
    if (node.kind === 'reference')
      return holdsReference(childrenAt(doc, target), id)
        ? doc
        : append(doc, target, referenceBlock(node.point, newId()));
    const placed = targetOf(doc, id);
    if (placed !== undefined) return node.children.reduce(placeNode(placed, newId), doc);
    const block = pointBlock(node.point, newId());
    return node.children.reduce(placeNode({ block: block.id }, newId), append(doc, target, block));
  };

/** Places a tree: a page for its top point, unless it is placed already, and its points under it. */
const placeTree =
  (newId: () => string) =>
  (doc: PlannerDocument, tree: OutlineTree): PlannerDocument => {
    const placed = targetOf(doc, tree.point.ref.id);
    if (placed !== undefined) return tree.children.reduce(placeNode(placed, newId), doc);
    const page = pointPage(tree.point, newId());
    return tree.children.reduce(placeNode({ page: page.id }, newId), {
      ...doc,
      lists: [...(doc.lists ?? []), page],
    });
  };

/** Places trees into the outline (INV-PLN-022). */
export const placeTrees = (
  doc: PlannerDocument,
  trees: readonly OutlineTree[],
  newId: () => string,
): PlannerDocument => trees.reduce(placeTree(newId), doc);

/** Returns how many points and references a document holds as placed. */
export const countPlaced = (
  doc: PlannerDocument,
): { readonly points: number; readonly references: number } => {
  const blocks = everyBlock(doc).map(({ block }) => block);
  return {
    points:
      blocks.filter(isPlacedPoint).length +
      (doc.lists ?? []).filter((page) => page.point !== undefined).length,
    references: blocks.filter((block) => block.type === REFERENCE_LINE).length,
  };
};
