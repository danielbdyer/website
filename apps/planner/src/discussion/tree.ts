// Trees of points (EPIC.md Phase 4, "Trees"; DECISIONS.md D-014, messages 17 and 18). An agent
// proposes a whole tree in one call, as a list of points that name their parents. The planner finds
// each point's block from its quotes, then cuts the tree into packets of at most five points, parents
// before their children (INV-PLN-021). The person can answer the packets in any order. What they
// accept folds into trees: each point they have with points under it, and no parent of its own, is a
// tree, shown as a page named for that point. Pure.

import { everyBlock, parseDocument, plainText } from '../agent/blocks';
import { fail, type CommentInput, type SuggestionInput } from './check';
import { acceptedEntities, type Entity } from './entities';
import { findSchema, suggestionsOf } from './fold';
import { findQuote, nameFieldIn, nameKey, PACKET, pointName } from './packet';
import { asWords, readableValue } from './readable';
import type { Anchor, DiscussionState, InputValue, Schema } from './types';

/** A point and the branches under it. */
export interface Branch<T> {
  readonly point: T;
  readonly branches: readonly Branch<T>[];
}

const sizeOf = <T>(branch: Branch<T>): number =>
  branch.branches.reduce((size, one) => size + sizeOf(one), 1);

/** Returns a branch's points from the top, each before the points under it. */
export const pointsIn = <T>(branch: Branch<T>): readonly T[] => [
  branch.point,
  ...branch.branches.flatMap(pointsIn),
];

/** Cuts branches into packets. The first packet holds at most `first` points and can be empty; the
 *  others hold at most `size`. */
const cutBranches = <T>(
  branches: readonly Branch<T>[],
  size: number,
  first: number,
): readonly (readonly T[])[] =>
  branches.reduce<readonly (readonly T[])[]>(
    (packets, branch) => {
      const index = packets.length - 1;
      const last = packets[index] ?? [];
      const room = (index === 0 ? first : size) - last.length;
      const count = sizeOf(branch);
      if (count <= room) return packets.with(index, [...last, ...pointsIn(branch)]);
      if (count <= size) return [...packets, pointsIn(branch)];
      const [head = [], ...rest] = cutBranches(branch.branches, size, size - 1);
      return [...packets, [branch.point, ...head], ...rest];
    },
    [[]],
  );

/** Cuts a tree into packets of at most `size` points (INV-PLN-021). It goes through the tree from
 *  the top, parents before their children. A branch of `size` points or fewer stays in one packet,
 *  with the branches before it when there is room. A larger branch starts a new packet with its top
 *  point. Its own branches are cut the same way. */
export const cutTree = <T>(
  branches: readonly Branch<T>[],
  size: number = PACKET.parts,
): readonly (readonly T[])[] =>
  cutBranches(branches, size, size).filter((packet) => packet.length > 0);

/** One point of a tree an agent proposes. */
export interface PointInput {
  /** The block it is for. Default: the block holding its first quote, or else its parent's block. */
  readonly block?: string | undefined;
  /** None for a plain point, whose words are its one value, text. */
  readonly tag?: string | undefined;
  readonly values: Readonly<Record<string, InputValue>>;
  readonly quotes?: Readonly<Record<string, string>> | undefined;
  readonly confidence: number;
  /** The name of the point it sits under: another point of the tree, or something the person
   *  has. Null moves a point the person has to the top. */
  readonly parent?: string | null | undefined;
}

/** A point ready to write: a suggestion, with the other blocks its quotes come from. */
interface PlacedPoint extends SuggestionInput {
  readonly quoted: readonly string[];
}

interface BlockText {
  readonly block: string;
  readonly text: string;
}

/** Returns the block that holds a quote's words: the one block that does, or among several the one
 *  the discussion is about. Undefined when no block holds them. */
const blockOfQuote = (
  quote: string,
  blocks: readonly BlockText[],
  anchors: readonly Anchor[],
): string | undefined => {
  const holding = blocks.filter(({ text }) => findQuote(text, quote) !== undefined);
  if (holding.length <= 1) return holding[0]?.block;
  const anchored = holding.filter(({ block }) => anchors.some((anchor) => anchor.block === block));
  if (anchored.length === 1) return anchored[0]?.block;
  return fail(
    `The words "${quote}" are in more than one block (${holding.map(({ block }) => block).join(', ')}). Quote more of the words, or give the point's block.`,
  );
};

interface Placing {
  readonly points: readonly PointInput[];
  readonly names: readonly (string | undefined)[];
  readonly parents: readonly number[];
  readonly blocks: readonly BlockText[];
  readonly anchors: readonly Anchor[];
}

/** Places a point: finds its block, then places the points under it. `above` is its parent's
 *  block, if its parent is in the tree. */
const placePoint =
  (placing: Placing, above?: string) =>
  (index: number): Branch<PlacedPoint> => {
    const point = placing.points[index] ?? fail(`No point ${String(index)}.`);
    const homes = Object.values(point.quotes ?? {}).flatMap((quote) => {
      const block = blockOfQuote(quote, placing.blocks, placing.anchors);
      return block === undefined ? [] : [block];
    });
    const block =
      point.block ??
      homes[0] ??
      above ??
      placing.anchors[0]?.block ??
      fail(`Give the point "${placing.names[index] ?? ''}" a block, or quote the person's words.`);
    const children = placing.parents.flatMap((parent, at) => (parent === index ? [at] : []));
    return {
      point: { ...point, block, quoted: [...new Set(homes)].filter((home) => home !== block) },
      branches: children.map(placePoint(placing, block)),
    };
  };

/** Refuses a tree in which two points have the same name. */
const checkNames = (names: readonly (string | undefined)[]): void => {
  const keys = names.flatMap((name) => (name === undefined ? [] : [nameKey(name)]));
  const twice = keys.find((key, index) => keys.indexOf(key) !== index);
  if (twice !== undefined)
    fail(`Two points in the tree are named "${twice}". A point is found by its name.`);
};

/** Returns, for each point, the index of its parent in the tree, or -1 for a top point. */
const parentsIn = (
  points: readonly PointInput[],
  names: readonly (string | undefined)[],
): readonly number[] =>
  points.map(({ parent }, index) =>
    typeof parent === 'string'
      ? names.findIndex(
          (name, at) => at !== index && name !== undefined && nameKey(name) === nameKey(parent),
        )
      : -1,
  );

/** Turns a tree an agent proposes into the comments that carry it, one for each packet. `anchors`
 *  are the blocks of the discussion it goes in, or none for a new discussion. */
export const treeComments = (
  document: unknown,
  schema: Schema,
  anchors: readonly Anchor[],
  points: readonly PointInput[],
): readonly CommentInput[] => {
  if (points.length === 0) fail('A tree needs at least one point.');
  const names = points.map((point) => pointName(schema, point));
  checkNames(names);
  const parents = parentsIn(points, names);
  const blocks = everyBlock(parseDocument(document)).map(({ block }) => ({
    block: block.id,
    text: plainText(block),
  }));
  const placing = { points, names, parents, blocks, anchors };
  const tops = parents.flatMap((parent, index) => (parent === -1 ? [index] : []));
  const branches = tops.map(placePoint(placing));
  if (branches.flatMap(pointsIn).length < points.length)
    fail('Some points sit under each other. Every point needs a way up to a top point.');
  return cutTree(branches).map((packet) => ({
    text: '',
    suggestions: packet.map(({ quoted: _quoted, ...suggestion }) => suggestion),
    quoted: [...new Set(packet.flatMap(({ quoted }) => quoted))],
  }));
};

/** A point the person has, with the points under it and the references placed under it. */
export interface PointNode {
  readonly kind: 'point';
  readonly entity: Entity;
  readonly children: readonly TreeNode[];
}

/** A reference to a point that lives elsewhere: under `livesUnder`, or at the top. */
export interface ReferenceNode {
  readonly kind: 'reference';
  readonly entity: Entity;
  readonly livesUnder: Entity | undefined;
}

export type TreeNode = PointNode | ReferenceNode;

export interface Trees {
  /** Each point with points or references under it and no parent the person has, with every point
   *  under it. */
  readonly trees: readonly PointNode[];
  /** Points with a parent the person doesn't have and no points under them. */
  readonly waiting: readonly Entity[];
}

/** Returns the points above an entity, nearest first, by the parents found so far. */
const ancestorsOf = (index: number, parents: ReadonlyMap<number, number>): readonly number[] => {
  const parent = parents.get(index);
  return parent === undefined ? [] : [parent, ...ancestorsOf(parent, parents)];
};

/** Returns the parent each point was suggested with, by the point's name, whatever the person
 *  decided. A later suggestion of the same name counts over an earlier one. */
const suggestedParents = (state: DiscussionState): ReadonlyMap<string, string> =>
  new Map(
    Object.values(state.discussions)
      .toSorted((a, b) => a.number - b.number)
      .flatMap((discussion) => {
        const schema = findSchema(state, discussion.schema);
        return suggestionsOf(discussion).flatMap((suggestion) => {
          const name = pointName(schema, suggestion);
          return name === undefined || typeof suggestion.parent !== 'string'
            ? []
            : [[nameKey(name), suggestion.parent] as const];
        });
      }),
  );

/** Returns a parent's name, then the names above it that points were suggested under. */
const namesAbove = (
  parent: string,
  suggested: ReadonlyMap<string, string>,
  seen: readonly string[] = [],
): readonly string[] => {
  const key = nameKey(parent);
  if (seen.includes(key)) return [];
  const next = suggested.get(key);
  return [parent, ...(next === undefined ? [] : namesAbove(next, suggested, [...seen, key]))];
};

/** Returns the index of the entity a place's name finds for the entity at `self`: the one with that
 *  name, or else the nearest point above it that the person has. -1 when there is none. */
const placeOf = (
  name: string,
  self: number,
  entities: readonly Entity[],
  suggested: ReadonlyMap<string, string>,
): number =>
  namesAbove(name, suggested)
    .map((above) =>
      entities.findIndex(
        (one, at) => at !== self && one.name !== undefined && nameKey(one.name) === nameKey(above),
      ),
    )
    .find((at) => at !== -1) ?? -1;

/** Finds each entity's parent among the others, by name, in the order the person accepted them.
 *  When the person doesn't have the parent, the nearest point above it that they have is the parent.
 *  A parent that would make a loop is left out. */
const parentsOf = (
  entities: readonly Entity[],
  suggested: ReadonlyMap<string, string>,
): ReadonlyMap<number, number> =>
  entities.reduce<ReadonlyMap<number, number>>((parents, entity, index) => {
    const { parent } = entity.suggestion;
    if (typeof parent !== 'string') return parents;
    const found = placeOf(parent, index, entities, suggested);
    if (found === -1 || ancestorsOf(found, parents).includes(index)) return parents;
    return new Map([...parents, [index, found]]);
  }, new Map());

/** Returns, for each place, the entities referenced there, found by name as parents are. A reference
 *  in the place where its point lives is left out. */
const referencesOf = (
  entities: readonly Entity[],
  suggested: ReadonlyMap<string, string>,
  parents: ReadonlyMap<number, number>,
): ReadonlyMap<number, readonly number[]> =>
  entities.reduce<ReadonlyMap<number, readonly number[]>>(
    (places, entity, index) =>
      entity.references.reduce((more, name) => {
        const place = placeOf(name, index, entities, suggested);
        if (place === -1 || parents.get(index) === place) return more;
        return new Map([...more, [place, [...(more.get(place) ?? []), index]]]);
      }, places),
    new Map(),
  );

/** Returns the trees the person has (EPIC.md Phase 4, "Trees"). */
export const treesOf = (state: DiscussionState): Trees => {
  const entities = acceptedEntities(state);
  const suggested = suggestedParents(state);
  const parents = parentsOf(entities, suggested);
  const references = referencesOf(entities, suggested, parents);
  const childrenOf = (index: number): readonly number[] =>
    entities.flatMap((_, at) => (parents.get(at) === index ? [at] : []));
  const referenceOf = (index: number): readonly ReferenceNode[] => {
    const entity = entities[index];
    const home = parents.get(index);
    return entity === undefined
      ? []
      : [
          {
            kind: 'reference',
            entity,
            livesUnder: home === undefined ? undefined : entities[home],
          },
        ];
  };
  const nodeOf = (index: number): readonly PointNode[] => {
    const entity = entities[index];
    if (entity === undefined) return [];
    const under = [
      ...childrenOf(index).flatMap(nodeOf),
      ...(references.get(index) ?? []).flatMap(referenceOf),
    ];
    return [{ kind: 'point', entity, children: under }];
  };
  const tops = entities.flatMap((_, index) =>
    parents.has(index) || (childrenOf(index).length === 0 && !references.has(index))
      ? []
      : nodeOf(index),
  );
  const waiting = entities.filter(
    (entity, index) =>
      typeof entity.suggestion.parent === 'string' &&
      !parents.has(index) &&
      childrenOf(index).length === 0,
  );
  return { trees: tops, waiting };
};

/** Renders a point on one line: its name, its tag as #Tag, then its other values. */
const renderPoint = (state: DiscussionState, entity: Entity): string => {
  const { suggestion } = entity;
  const nameField = nameFieldIn(findSchema(state, entity.schema), suggestion);
  const tag = suggestion.tag === undefined ? '' : ` #${suggestion.tag}`;
  const values = Object.entries(suggestion.values).flatMap(([field, value]) =>
    field === nameField ? [] : [` · ${asWords(field)}: ${readableValue(value)}`],
  );
  return `${entity.name ?? '(no name)'}${tag}${values.join('')}`;
};

/** Renders a reference on one line: ↗, the point's name, and where the point lives. */
const renderReference = ({ entity, livesUnder }: ReferenceNode): string =>
  `↗ ${entity.name ?? '(no name)'} (lives ${livesUnder === undefined ? 'at the top' : `under ${livesUnder.name ?? '(no name)'}`})`;

const renderNode =
  (state: DiscussionState, depth: number) =>
  (node: TreeNode): readonly string[] =>
    node.kind === 'reference'
      ? [`${'  '.repeat(depth)}- ${renderReference(node)}`]
      : [
          `${'  '.repeat(depth)}- ${renderPoint(state, node.entity)}`,
          ...node.children.flatMap(renderNode(state, depth + 1)),
        ];

/** Renders each tree as a page named for its top point, with the points under it as an outline. */
export const renderTrees = (state: DiscussionState): string => {
  const { trees, waiting } = treesOf(state);
  if (trees.length === 0 && waiting.length === 0)
    return 'No trees yet. A tree is a point the person has with points under it.';
  const pages = trees.flatMap((tree) => [
    `## ${renderPoint(state, tree.entity)}`,
    ...tree.children.flatMap(renderNode(state, 0)),
    '',
  ]);
  const under =
    waiting.length === 0
      ? []
      : [
          'Under a point the person doesn’t have yet:',
          ...waiting.map(
            (entity) => `- ${renderPoint(state, entity)} (under ${entity.suggestion.parent ?? ''})`,
          ),
        ];
  return [...pages, ...under].join('\n').trim();
};
