// Links between points by id (EPIC.md Phase 4, "Adding to a schema, links by id, and queries"). An
// agent writes a link field's value as a name or a list of names, or ids. When the packet is
// written, the planner finds what each name names: a part of the same packet or tree, an earlier
// part of the discussion, a point the person has, or a goal. It keeps that thing's id, with its name
// as it was then. A name that matches nothing, or more than one thing, is refused (INV-PLN-024).
// Pure.

import { acceptedEntities } from './entities';
import { fail } from './fail';
import { latestDecision, suggestionsOf } from './fold';
import { isSameEntity, nameKey, pointName, type GoalName, type PointValues } from './packet';
import type {
  Discussion,
  DiscussionState,
  FieldValue,
  InputValue,
  Link,
  Schema,
  Suggestion,
  Tag,
} from './types';

/** Something a link can name: a point, a part or a goal, with its id, its name and its tag. */
export interface Linkable {
  readonly kind: 'point' | 'goal';
  readonly id: string;
  readonly name: string;
  /** The point's tag, or undefined for a plain point or a goal. */
  readonly tag: string | undefined;
}

/** Returns what a link can name that the person has: their points and their goals. */
export const linkablesOf = (
  state: DiscussionState,
  goals: readonly GoalName[],
): readonly Linkable[] => [
  ...acceptedEntities(state).flatMap((entity) =>
    entity.name === undefined
      ? []
      : [
          {
            kind: 'point' as const,
            id: entity.suggestion.id,
            name: entity.name,
            tag: entity.suggestion.tag,
          },
        ],
  ),
  ...goals.map(({ id, name }) => ({ kind: 'goal' as const, id, name, tag: undefined })),
];

/** A part that has its id, before or after it is written. */
export interface PartWithId {
  readonly id: string;
  readonly tag?: string | undefined;
  readonly values: PointValues;
}

/** Returns new parts as things a link can name: each part with a name that is not the same entity
 *  as a point in `known`, which a link to its name already finds. A part never updates a goal. */
export const newLinkables = (
  schema: Schema | undefined,
  parts: readonly PartWithId[],
  known: readonly Linkable[],
): readonly Linkable[] =>
  parts.flatMap((part) => {
    const name = pointName(schema, part);
    if (name === undefined) return [];
    const point = { name, tag: part.tag };
    return known.some((one) => one.kind === 'point' && isSameEntity(one, point))
      ? []
      : [{ kind: 'point' as const, id: part.id, ...point }];
  });

/** Returns the parts of a discussion a link can name that are still open: neither accepted, which
 *  makes them something the person has, nor declined. */
export const openLinkablesIn = (
  schema: Schema | undefined,
  discussion: Discussion,
  known: readonly Linkable[],
): readonly Linkable[] =>
  newLinkables(
    schema,
    suggestionsOf(discussion).filter((suggestion: Suggestion) => {
      const kind = latestDecision(discussion, suggestion.id)?.kind;
      return kind !== 'accepted' && kind !== 'declined';
    }),
    known,
  );

const TAGGED = /^(.*\S)\s+#([^\s#]+)$/u;

/** Returns a written name and the tag written after it, as in "Rest #Habit". */
const splitTag = (written: string): { readonly name: string; readonly tag?: string } => {
  const match = TAGGED.exec(written.trim());
  return match?.[1] === undefined || match[2] === undefined
    ? { name: written.trim() }
    : { name: match[1], tag: match[2] };
};

const withoutRepeats = (linkables: readonly Linkable[]): readonly Linkable[] =>
  linkables.filter((one, index, all) => all.findIndex(({ id }) => id === one.id) === index);

/** Returns a linkable as an agent writes it: its name, with its tag as #Tag. */
export const describeLinkable = ({ name, tag }: Linkable): string =>
  tag === undefined ? name : `${name} #${tag}`;

/** Returns up to three names that share a word of four letters or more with `name`, for an
 *  error. */
const namesSharingWords = (name: string, linkables: readonly Linkable[]): readonly string[] => {
  const words = new Set(
    nameKey(name)
      .split(' ')
      .filter((word) => word.length > 3),
  );
  return withoutRepeats(linkables)
    .filter((one) =>
      nameKey(one.name)
        .split(' ')
        .some((word) => words.has(word)),
    )
    .slice(0, 3)
    .map(describeLinkable);
};

/** Returns the link a written name or id makes. Refuses a name that matches nothing, or more than
 *  one thing. */
export const linkTo = (written: string, linkables: readonly Linkable[]): Link => {
  const byId = linkables.find(({ id }) => id === written.trim());
  if (byId !== undefined) return { id: byId.id, name: byId.name };
  const { name, tag } = splitTag(written);
  const key = nameKey(name);
  const matches = withoutRepeats(
    linkables.filter((one) => nameKey(one.name) === key && (tag === undefined || one.tag === tag)),
  );
  const [match] = matches;
  if (match !== undefined && matches.length === 1) return { id: match.id, name: match.name };
  if (match !== undefined)
    return fail(
      `"${written}" names more than one thing: ${matches.map((one) => `${describeLinkable(one)} (id ${one.id})`).join(', ')}. Write the name with its tag, such as "${describeLinkable(match)}", or give the id.`,
    );
  const near = namesSharingWords(name, linkables);
  const hint = near.length === 0 ? '' : ` Names that share a word with it: ${near.join('; ')}.`;
  return fail(
    `Nothing is named "${written}". A link names a part of this packet or tree, an earlier part of the discussion, a point the person has, or a goal.${hint} query_points and read_trees show what the person has.`,
  );
};

/** Returns the names a link field's value holds: one name, or a list of names. */
const namesIn = (value: InputValue): readonly string[] => {
  if (typeof value === 'string') return [value];
  return typeof value === 'number' ? [] : value;
};

/** Returns a part's values as they are kept: each link field's names as links. */
export const withLinks = (
  tag: Tag | undefined,
  values: Readonly<Record<string, InputValue>>,
  linkables: readonly Linkable[],
): Readonly<Record<string, FieldValue>> =>
  Object.fromEntries(
    Object.entries(values).map(([field, value]): readonly [string, FieldValue] => {
      const isLink = tag?.fields.some(({ name, kind }) => name === field && kind === 'link');
      if (isLink === true) return [field, namesIn(value).map((name) => linkTo(name, linkables))];
      return typeof value === 'object'
        ? fail(`Only a link field takes a list of names. Field ${field} is not a link field.`)
        : [field, value];
    }),
  );

/** Returns the links a value holds, or none when it holds text or a number. */
export const linksIn = (value: FieldValue): readonly Link[] =>
  typeof value === 'object' ? value : [];
