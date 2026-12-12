// Questions about what the person has (EPIC.md Phase 4, "Adding to a schema, links by id, and
// queries"). A query chooses the points the person has by tag, by field values, by what they link to
// and by the point they sit under. Each point is shown with the points above it, its values, the
// points it links to and the points that link to it. A name in a text field that matches nothing is
// shown too, when it is written as [[Name]] or when the same field links somewhere for another point
// of its tag. Pure.

import { acceptedEntities, type Entity } from './entities';
import { fail } from './fail';
import { findSchema, schemaInUse } from './fold';
import { describeLinkable, linkablesOf, linksIn, linkTo, type Linkable } from './links';
import { bracketNames, goalNames, nameFieldIn, nameKey, namesInText, POINT_TEXT } from './packet';
import { asWords, readableValue } from './readable';
import { treesOf, type TreeNode } from './tree';
import type { DiscussionState, FieldValue, Tag } from './types';

export const QUERY = { most: 30, limit: 100 } as const;

/** A condition on one field. With none of is, has, from and to, the field only needs a value. */
export interface FieldCondition {
  readonly field: string;
  /** The value itself, or for a link field the name or id of what it links to. */
  readonly is?: string | number | undefined;
  /** Words the value holds. */
  readonly has?: string | undefined;
  /** The first date, month (yyyy-mm) or number the value may be. */
  readonly from?: string | number | undefined;
  /** The last date, month (yyyy-mm) or number the value may be. */
  readonly to?: string | number | undefined;
}

export interface QueryRequest {
  readonly tag?: string | undefined;
  readonly where?: readonly FieldCondition[] | undefined;
  /** The name or id of a point or goal the points link to. */
  readonly linksTo?: string | undefined;
  /** The name or id of a point the points sit under, at any depth. */
  readonly under?: string | undefined;
  readonly limit?: number | undefined;
}

/** A link a point makes, through one of its fields. */
interface Out {
  readonly field: string;
  readonly target: Linkable;
}

/** A name in a text field that matches nothing. */
interface NameWithoutMatch {
  readonly field: string;
  readonly name: string;
}

/** What a query shows of a point. */
interface PointFacts {
  readonly entity: Entity;
  readonly self: Linkable;
  /** The points above it, from the top down. */
  readonly above: readonly Entity[];
  readonly outs: readonly Out[];
  readonly unmatched: readonly NameWithoutMatch[];
}

/** A name a text value holds, and whether it was written as [[Name]]. */
interface TextName {
  readonly name: string;
  readonly isBracketed: boolean;
}

const tagOf = (state: DiscussionState, entity: Entity): Tag | undefined =>
  [findSchema(state, entity.schema), schemaInUse(state)]
    .flatMap((schema) => schema?.tags ?? [])
    .find(({ name }) => name === entity.suggestion.tag);

/** Returns the names a point's text value holds: those in brackets, or else its whole names, unless
 *  the value is the point's name. */
const textNamesOf = (
  state: DiscussionState,
  entity: Entity,
  field: string,
  value: string,
): readonly TextName[] => {
  const { suggestion } = entity;
  const isText =
    suggestion.tag === undefined
      ? field === POINT_TEXT
      : tagOf(state, entity)?.fields.find(({ name }) => name === field)?.kind === 'text';
  if (!isText) return [];
  const bracketed = bracketNames(value);
  if (bracketed.length > 0) return bracketed.map((name) => ({ name, isBracketed: true }));
  if (field === nameFieldIn(findSchema(state, entity.schema), suggestion)) return [];
  return namesInText(value).flatMap((written) => {
    const name = written.trim();
    return name === '' ? [] : [{ name, isBracketed: false }];
  });
};

const fieldKey = (entity: Entity, field: string): string =>
  `${entity.suggestion.tag ?? ''}.${field}`;

/** Returns the points above each point, from the top down, by the point's id. */
const aboveEach = (trees: readonly TreeNode[]): ReadonlyMap<string, readonly Entity[]> => {
  const walk = (node: TreeNode, above: readonly Entity[]): readonly [string, Entity[]][] =>
    node.kind === 'reference'
      ? []
      : [
          [node.entity.suggestion.id, [...above]],
          ...node.children.flatMap((child) => walk(child, [...above, node.entity])),
        ];
  return new Map(trees.flatMap((tree) => walk(tree, [])));
};

/** Returns, for each point the person has, the points above it, what it links to and the names in
 *  its text fields that match nothing. */
const factsOf = (state: DiscussionState, linkables: readonly Linkable[]): readonly PointFacts[] => {
  const byId = new Map(linkables.map((one) => [one.id, one]));
  const above = aboveEach(treesOf(state).trees);
  const found = acceptedEntities(state).flatMap((entity) => {
    const self = byId.get(entity.suggestion.id);
    if (self === undefined) return [];
    const findByName = (name: string) =>
      linkables.find((one) => one.id !== self.id && nameKey(one.name) === nameKey(name));
    const values = Object.entries(entity.suggestion.values);
    const kept = values.flatMap(([field, value]) =>
      linksIn(value).map((link) => ({
        field,
        target: byId.get(link.id) ?? { kind: 'point' as const, ...link, tag: undefined },
      })),
    );
    const written = values.flatMap(([field, value]) =>
      typeof value === 'string'
        ? textNamesOf(state, entity, field, value).map((text) => ({
            field,
            text,
            target: findByName(text.name),
          }))
        : [],
    );
    return [{ entity, self, above: above.get(self.id) ?? [], kept, written }];
  });
  const linking = new Set(
    found.flatMap(({ entity, written }) =>
      written.flatMap(({ field, target }) =>
        target === undefined ? [] : [fieldKey(entity, field)],
      ),
    ),
  );
  return found.map(({ entity, self, above: points, kept, written }) => ({
    entity,
    self,
    above: points,
    outs: [
      ...kept,
      ...written.flatMap(({ field, target }) => (target === undefined ? [] : [{ field, target }])),
    ],
    unmatched: written.flatMap(({ field, text, target }) =>
      target === undefined && (text.isBracketed || linking.has(fieldKey(entity, field)))
        ? [{ field, name: text.name }]
        : [],
    ),
  }));
};

const asNumber = (value: string | number): number | undefined => {
  if (typeof value === 'number') return value;
  return /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : undefined;
};

/** Compares a value with a bound: as numbers when both are numbers, and otherwise as text, which
 *  orders dates written as yyyy-mm-dd. */
const compare = (value: string | number, bound: string | number): number => {
  const [a, b] = [asNumber(value), asNumber(bound)];
  if (a !== undefined && b !== undefined) return a - b;
  return String(value).localeCompare(String(bound));
};

/** Says whether a value meets a condition's is, has, from and to. A link value meets is when it
 *  links to that name or id, and has when its names hold the words. */
const meets = (value: FieldValue, condition: FieldCondition): boolean => {
  const { is, has, from, to } = condition;
  const links = linksIn(value);
  const text = readableValue(value);
  const isMet =
    is === undefined ||
    (typeof value === 'object'
      ? links.some(({ id, name }) => id === String(is) || nameKey(name) === nameKey(String(is)))
      : compare(value, is) === 0 || nameKey(text) === nameKey(String(is)));
  const hasMet = has === undefined || nameKey(text).includes(nameKey(has));
  const isRange = typeof value !== 'object';
  const fromMet = from === undefined || (isRange && compare(value, from) >= 0);
  const toMet =
    to === undefined ||
    (isRange && (compare(value, to) <= 0 || String(value).startsWith(String(to))));
  return isMet && hasMet && fromMet && toMet;
};

const meetsAll = (entity: Entity, where: readonly FieldCondition[]): boolean =>
  where.every((condition) => {
    const entry = Object.entries(entity.suggestion.values).find(
      ([field]) => nameKey(field) === nameKey(condition.field),
    );
    return entry !== undefined && meets(entry[1], condition);
  });

/** Refuses a tag no schema has, and a field the tag doesn't have. */
const checkQuery = (state: DiscussionState, request: QueryRequest): void => {
  if (request.tag === undefined) return;
  const tags = Object.values(state.schemas).flatMap(({ tags: each }) => each);
  const tag =
    tags.find(({ name }) => nameKey(name) === nameKey(request.tag ?? '')) ??
    fail(
      `No schema has a tag ${request.tag}. Tags in the schema in use: ${schemaInUse(state)
        .tags.map(({ name }) => name)
        .join(', ')}.`,
    );
  const fields = tags
    .filter(({ name }) => name === tag.name)
    .flatMap(({ fields: each }) => each.map(({ name }) => name));
  const unknown = (request.where ?? []).find(
    ({ field }) => !fields.some((name) => nameKey(name) === nameKey(field)),
  );
  if (unknown !== undefined)
    fail(
      `Tag ${tag.name} has no field ${unknown.field}. Its fields: ${[...new Set(fields)].join(', ')}.`,
    );
};

/** Returns the points a query chooses, in the order the person accepted them. */
const choosePoints = (
  state: DiscussionState,
  facts: readonly PointFacts[],
  linkables: readonly Linkable[],
  request: QueryRequest,
): readonly PointFacts[] => {
  checkQuery(state, request);
  const target = request.linksTo === undefined ? undefined : linkTo(request.linksTo, linkables);
  const top = request.under === undefined ? undefined : linkTo(request.under, linkables);
  if (top !== undefined && linkables.find(({ id }) => id === top.id)?.kind === 'goal')
    fail(`${request.under ?? ''} is a goal. under names a point.`);
  return facts.filter(
    ({ entity, above, outs }) =>
      (request.tag === undefined ||
        nameKey(entity.suggestion.tag ?? '') === nameKey(request.tag)) &&
      meetsAll(entity, request.where ?? []) &&
      (target === undefined || outs.some((out) => out.target.id === target.id)) &&
      (top === undefined || above.some(({ suggestion }) => suggestion.id === top.id)),
  );
};

const describeOut = ({ field, target }: Out): string =>
  `${describeLinkable(target)} (${target.kind === 'goal' ? 'goal' : 'id'} ${target.id}, through ${field})`;

/** Returns the line that says what a point sits under: the points above it, or a parent the person
 *  doesn't have yet. None for a point at the top. */
const underLine = (
  above: readonly Entity[],
  parent: string | null | undefined,
): readonly string[] => {
  if (above.length > 0)
    return [`  Under: ${above.map(({ name }) => name ?? '(no name)').join(' › ')}`];
  return typeof parent === 'string'
    ? [`  Under: ${parent}, which the person doesn’t have yet`]
    : [];
};

/** Renders one point: its name, tag and id, then what is above it, its values and its links. */
const renderFacts =
  (state: DiscussionState, facts: readonly PointFacts[]) =>
  ({ entity, self, above, outs, unmatched }: PointFacts): readonly string[] => {
    const { suggestion } = entity;
    const nameField = nameFieldIn(findSchema(state, entity.schema), suggestion);
    const values = Object.entries(suggestion.values).flatMap(([field, value]) =>
      field === nameField ? [] : [`  ${asWords(field)}: ${readableValue(value)}`],
    );
    const under = underLine(above, suggestion.parent);
    const linkedFrom = facts.flatMap((other) =>
      other.outs.flatMap(({ field, target }) =>
        target.id === self.id ? [describeOut({ field, target: other.self })] : [],
      ),
    );
    return [
      `- ${describeLinkable(self)} (id ${self.id})`,
      ...under,
      ...values,
      ...(outs.length === 0 ? [] : [`  Links to: ${outs.map(describeOut).join('; ')}`]),
      ...(linkedFrom.length === 0 ? [] : [`  Linked from: ${linkedFrom.join('; ')}`]),
      ...(unmatched.length === 0
        ? []
        : [
            `  Matches nothing: ${unmatched.map(({ field, name }) => `"${name}" in ${field}`).join('; ')}`,
          ]),
    ];
  };

/** Renders the points a query chooses, for the query_points tool. */
export const renderQuery = (
  document: unknown,
  state: DiscussionState,
  request: QueryRequest,
): string => {
  const linkables = linkablesOf(state, goalNames(document));
  const facts = factsOf(state, linkables);
  const points = choosePoints(state, facts, linkables, request);
  if (points.length === 0)
    return 'No point the person has matches. read_trees shows every tree, and query_points with no conditions lists every point.';
  const limit = Math.min(request.limit ?? QUERY.most, QUERY.limit);
  const shown = points.slice(0, limit);
  const count = `${String(points.length)} point${points.length === 1 ? '' : 's'}`;
  const head =
    shown.length === points.length
      ? `${count} match, in the order the person accepted them:`
      : `${count} match. The first ${String(limit)}, in the order the person accepted them. Give a larger limit, at most ${String(QUERY.limit)}, or narrow the query, for the rest:`;
  return [head, ...shown.flatMap(renderFacts(state, facts))].join('\n');
};
