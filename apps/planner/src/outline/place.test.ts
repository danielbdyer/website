// Tests for placing trees (place.ts): placing never removes or changes a block, places each point
// once, and placing again with nothing new changes nothing (INV-PLN-022).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { everyBlock, type Block, type Page, type PlannerDocument } from '../agent/blocks';
import { newId, planner } from '../discussion/fixtures';
import {
  countPlaced,
  isPlacedPoint,
  pageHoldingPoint,
  placeTrees,
  REFERENCE_LINE,
  type OutlineNode,
  type OutlinePoint,
  type OutlineTree,
} from './place';

interface Shape {
  readonly keep: boolean;
  readonly children: readonly Shape[];
}

const { forest } = fc.letrec<{ shape: Shape; forest: readonly Shape[] }>((tie) => ({
  shape: fc.record({
    keep: fc.boolean(),
    children: fc.oneof(
      { depthSize: 'small' },
      fc.constant([]),
      fc.array(tie('shape'), { maxLength: 3 }),
    ),
  }),
  forest: fc.array(tie('shape'), { minLength: 1, maxLength: 3 }),
}));

const point = (index: number): OutlinePoint => ({
  name: `Point ${String(index)}`,
  tag: index % 2 === 0 ? 'pattern' : undefined,
  values: index % 3 === 0 ? { description: `About ${String(index)}` } : {},
  ref: { id: `p${String(index)}`, discussion: 'd1', quoted: ['b1'] },
});

/** Numbers a forest's points from the top, each before the points under it. With `pruned`, leaves
 *  out every point marked not to keep and the points under it, except a tree's top point. */
interface NodeAndNext {
  readonly node: OutlineTree | undefined;
  readonly next: number;
}

const treesOf = (shapes: readonly Shape[], pruned = false): readonly OutlineTree[] => {
  const number = (shape: Shape, next: number, top: boolean): NodeAndNext => {
    const kept = !pruned || top || shape.keep;
    const children = shape.children.reduce<{ nodes: OutlineNode[]; next: number }>(
      (done, child) => {
        const inner: NodeAndNext = number(child, done.next, false);
        return {
          nodes: inner.node === undefined ? done.nodes : [...done.nodes, inner.node],
          next: inner.next,
        };
      },
      { nodes: [], next: next + 1 },
    );
    const node: OutlineTree = { kind: 'point', point: point(next), children: children.nodes };
    return { node: kept ? node : undefined, next: children.next };
  };
  return shapes.reduce<{ trees: OutlineTree[]; next: number }>(
    (done, shape) => {
      const { node, next } = number(shape, done.next, true);
      return { trees: node === undefined ? done.trees : [...done.trees, node], next };
    },
    { trees: [], next: 0 },
  ).trees;
};

const pointIds = (trees: readonly OutlineNode[]): readonly string[] =>
  trees.flatMap((node) =>
    node.kind === 'reference' ? [] : [node.point.ref.id, ...pointIds(node.children)],
  );

/** Returns, for each placed point, the point it sits under in the document, or null at the top. */
const parentsIn = (doc: PlannerDocument): ReadonlyMap<string, string | null> => {
  const walk = (blocks: readonly Block[], parent: string | null): [string, string | null][] =>
    blocks.flatMap((block) =>
      isPlacedPoint(block) && block.point !== undefined
        ? [[block.point.id, parent], ...walk(block.children ?? [], block.point.id)]
        : walk(block.children ?? [], parent),
    );
  return new Map(
    (doc.lists ?? []).flatMap((page) =>
      page.point === undefined
        ? walk(page.items ?? [], null)
        : [[page.point.id, null] as [string, null], ...walk(page.items ?? [], page.point.id)],
    ),
  );
};

const treeParents = (trees: readonly OutlineTree[]): ReadonlyMap<string, string | null> => {
  const walk = (nodes: readonly OutlineNode[], parent: string): [string, string][] =>
    nodes.flatMap((node) =>
      node.kind === 'reference'
        ? []
        : [[node.point.ref.id, parent], ...walk(node.children, node.point.ref.id)],
    );
  return new Map(
    trees.flatMap((tree) => [
      [tree.point.ref.id, null] as [string, null],
      ...walk(tree.children, tree.point.ref.id),
    ]),
  );
};

const blocksById = (doc: PlannerDocument): ReadonlyMap<string, Block> =>
  new Map(everyBlock(doc).map(({ block }) => [block.id, block]));

const withoutChildren = ({ children: _children, ...rest }: Block) => rest;

/** Renames every placed point's block, as the person editing the outline would. */
const renamePlaced = (doc: PlannerDocument): PlannerDocument => {
  const rename = (blocks: readonly Block[]): readonly Block[] =>
    blocks.map((block) => ({
      ...block,
      ...(isPlacedPoint(block) ? { text: `${block.text ?? ''} (edited)` } : {}),
      ...(block.children === undefined ? {} : { children: rename(block.children) }),
    }));
  return {
    ...doc,
    lists: (doc.lists ?? []).map((page) => ({ ...page, items: rename(page.items ?? []) })),
  };
};

describe('placing trees (INV-PLN-022)', () => {
  it('places each point once, under the point it sits under, and again changes nothing', () => {
    fc.assert(
      fc.property(forest, (shapes) => {
        const trees = treesOf(shapes);
        const once = placeTrees(planner(), trees, newId);
        const ids = pointIds(trees);
        const placed = [
          ...everyBlock(once).flatMap(({ block }) =>
            isPlacedPoint(block) ? [block.point?.id] : [],
          ),
          ...(once.lists ?? []).flatMap((page) =>
            page.point === undefined ? [] : [page.point.id],
          ),
        ];
        expect(placed.toSorted()).toEqual([...ids].toSorted());
        expect(parentsIn(once)).toEqual(treeParents(trees));
        expect(placeTrees(once, trees, newId)).toEqual(once);
      }),
      { numRuns: 200 },
    );
  });

  it('keeps every block and edit when placing again, adding only at the end of a point’s children', () => {
    fc.assert(
      fc.property(forest, (shapes) => {
        const edited = renamePlaced(placeTrees(planner(), treesOf(shapes, true), newId));
        const again = placeTrees(edited, treesOf(shapes), newId);
        const after = blocksById(again);
        everyBlock(edited).forEach(({ block }) => {
          const now = after.get(block.id);
          expect(now && withoutChildren(now)).toEqual(withoutChildren(block));
          const ids = (block.children ?? []).map(({ id }) => id);
          expect(now?.children?.slice(0, ids.length).map(({ id }) => id) ?? []).toEqual(ids);
        });
        (edited.lists ?? []).forEach((page) => {
          const now = (again.lists ?? []).find(({ id }) => id === page.id);
          expect(now?.name).toBe(page.name);
          const ids = (page.items ?? []).map(({ id }) => id);
          expect(now?.items?.slice(0, ids.length).map(({ id }) => id)).toEqual(ids);
        });
        expect(parentsIn(again)).toEqual(treeParents(treesOf(shapes)));
      }),
      { numRuns: 200 },
    );
  });
});

const top = point(0);
const tree: OutlineTree = {
  kind: 'point',
  point: top,
  children: [
    {
      kind: 'point',
      point: point(1),
      children: [{ kind: 'point', point: point(2), children: [] }],
    },
    { kind: 'reference', point: point(7) },
  ],
};

describe('a placed tree', () => {
  it('is a doc page named for its top point, with bullets that carry tags, values and their point', () => {
    const doc = placeTrees(planner(), [tree], newId);
    const page = doc.lists?.at(-1);
    expect(page).toMatchObject({
      name: 'Point 0',
      kind: 'doc',
      tag: 'pattern',
      values: { description: 'About 0' },
      point: top.ref,
    });
    const [first, reference] = page?.items ?? [];
    expect(first).toMatchObject({ type: 'bullet', text: 'Point 1', point: point(1).ref });
    expect(first?.tag).toBeUndefined();
    expect(first?.children?.[0]).toMatchObject({ text: 'Point 2', tag: 'pattern' });
    expect(reference).toMatchObject({ type: REFERENCE_LINE, text: 'Point 7', point: point(7).ref });
    expect(countPlaced(doc)).toEqual({ points: 3, references: 1 });
    expect(pageHoldingPoint(doc, 'p0')).toBe(page);
    expect(pageHoldingPoint(doc, 'p2')).toBe(page);
    expect(pageHoldingPoint(doc, 'p7')).toBeUndefined();
  });

  it('puts points accepted since under a point the person moved to another page', () => {
    const placed = placeTrees(planner(), [tree], newId);
    const page = placed.lists?.at(-1);
    const [first] = page?.items ?? [];
    const moveFirst = (one: Page): Page => {
      if (one.id === 'p1')
        return { ...one, items: [...(one.items ?? []), ...(first ? [first] : [])] };
      if (one.id === page?.id)
        return { ...one, items: (one.items ?? []).filter(({ id }) => id !== first?.id) };
      return one;
    };
    const moved: PlannerDocument = { ...placed, lists: (placed.lists ?? []).map(moveFirst) };
    const grown: OutlineTree = {
      ...tree,
      children: [
        {
          kind: 'point',
          point: point(1),
          children: [
            { kind: 'point', point: point(2), children: [] },
            { kind: 'point', point: point(3), children: [] },
          ],
        },
      ],
    };
    const again = placeTrees(moved, [grown], newId);
    const reading = again.lists?.find(({ id }) => id === 'p1');
    expect(reading?.items?.at(-1)?.children?.map(({ text }) => text)).toEqual([
      'Point 2',
      'Point 3',
    ]);
    expect(countPlaced(again)).toEqual({ points: 4, references: 1 });
  });

  it('writes a point’s name as text, so its words can’t become markup', () => {
    const named: OutlineTree = {
      ...tree,
      children: [{ kind: 'point', point: { ...point(1), name: 'A <b> & c' }, children: [] }],
    };
    expect(placeTrees(planner(), [named], newId).lists?.at(-1)?.items?.[0]?.text).toBe(
      'A &lt;b&gt; &amp; c',
    );
  });
});
