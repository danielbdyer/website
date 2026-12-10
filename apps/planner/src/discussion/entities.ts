// What the person has: each suggestion they accepted, with the updates they accepted after it folded
// in (EPIC.md Phase 4, "Answering many at once" and "Trees"). An update is an accepted suggestion with
// the same name as one accepted before it. Their tags are the same, or one of the two has none. Each
// value it gives replaces the old one, with its own quote or none. Its parent replaces the old parent.
// The other values stay. An update with a tag gives a plain point that tag, with the update's values
// in place of the point's words. An update that moves a point leaves a reference in the place it
// moved from (EPIC.md Phase 4, "A move leaves a reference"). Pure.

import { acceptedSuggestions, findSchema, type DecidedSuggestion } from './fold';
import { isSameEntity, nameKey, pointName } from './packet';
import type { DiscussionState, Suggestion } from './types';

/** An entity the person has, with its name, or undefined for one with no name. */
export interface Entity extends DecidedSuggestion {
  readonly name: string | undefined;
  /** The names of the places it moved from, where a reference to it stays. */
  readonly references: readonly string[];
}

/** Returns a suggestion under a parent, or at the top for null, or as it was for undefined. */
const withParent = (suggestion: Suggestion, parent: string | null | undefined): Suggestion => {
  if (parent === undefined) return suggestion;
  if (parent !== null) return { ...suggestion, parent };
  const { parent: _, ...atTop } = suggestion;
  return atTop;
};

/** Returns a suggestion with an update folded in. */
const withUpdate = (entity: Suggestion, update: Suggestion): Suggestion => {
  const parent = update.parent === undefined ? entity.parent : update.parent;
  if (update.tag === undefined && entity.tag !== undefined) return withParent(entity, parent);
  if (entity.tag === undefined && update.tag !== undefined)
    return withParent({ ...update, id: entity.id, block: entity.block }, parent);
  const replaced = new Set(Object.keys(update.values));
  const kept = Object.entries(entity.quotes ?? {}).filter(([field]) => !replaced.has(field));
  return withParent(
    {
      ...entity,
      values: { ...entity.values, ...update.values },
      quotes: { ...Object.fromEntries(kept), ...update.quotes },
    },
    parent,
  );
};

const entityOf = (state: DiscussionState, accepted: DecidedSuggestion): Entity => ({
  ...accepted,
  name: pointName(findSchema(state, accepted.schema), accepted.suggestion),
  references: [],
});

/** Returns the places an entity is referenced from once it lives under `parent`. The place it moved
 *  from joins them. The place it moved to leaves them. */
const referencesAfterMove = (
  entity: Entity,
  parent: string | null | undefined,
): readonly string[] => {
  const from = entity.suggestion.parent;
  const to = typeof parent === 'string' ? nameKey(parent) : undefined;
  const left = typeof from === 'string' && nameKey(from) !== to ? [from] : [];
  return [...entity.references, ...left].filter(
    (name, index, all) =>
      nameKey(name) !== to && all.findIndex((one) => nameKey(one) === nameKey(name)) === index,
  );
};

/** Returns the index of the entity an accepted suggestion updates: one with the same tag first, then
 *  one where either has no tag. -1 when it updates none. */
const indexOfSame = (entities: readonly Entity[], accepted: Entity): number => {
  const { name } = accepted;
  if (name === undefined) return -1;
  const tag = accepted.suggestion.tag;
  const isSame = (entity: Entity) =>
    entity.name !== undefined &&
    isSameEntity({ name: entity.name, tag: entity.suggestion.tag }, { name, tag });
  const sameTag = entities.findIndex((entity) => isSame(entity) && entity.suggestion.tag === tag);
  return sameTag === -1 ? entities.findIndex(isSame) : sameTag;
};

/** Returns each entity the person has, in the order they first accepted it. */
export const acceptedEntities = (state: DiscussionState): readonly Entity[] =>
  acceptedSuggestions(state)
    .toSorted((a, b) => a.decision.at.localeCompare(b.decision.at))
    .map((accepted) => entityOf(state, accepted))
    .reduce<readonly Entity[]>((entities, accepted) => {
      const index = indexOfSame(entities, accepted);
      const entity = entities[index];
      if (entity === undefined) return [...entities, accepted];
      const suggestion = withUpdate(entity.suggestion, accepted.suggestion);
      const schema = suggestion.tag === entity.suggestion.tag ? entity.schema : accepted.schema;
      return entities.with(index, {
        ...entity,
        suggestion,
        schema,
        name: pointName(findSchema(state, schema), suggestion) ?? entity.name,
        references: referencesAfterMove(entity, suggestion.parent),
      });
    }, []);
