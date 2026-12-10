// What the person has: each suggestion they accepted, with the updates they accepted after it folded
// in (EPIC.md Phase 4, "Answering many at once"). An update is an accepted suggestion with the same tag
// and name as one accepted before it. Each value it gives replaces the old one, with its own quote or
// none. The other values stay. Pure.

import { acceptedSuggestions, findSchema, type DecidedSuggestion } from './fold';
import { nameKey, nameOf } from './packet';
import type { DiscussionState, Suggestion } from './types';

/** Returns the tag and name that make suggestions the same entity, or undefined for one with no
 *  name. */
const entityKey = (state: DiscussionState, { suggestion, schema }: DecidedSuggestion) => {
  const tag = findSchema(state, schema)?.tags.find(({ name }) => name === suggestion.tag);
  const name = nameOf(tag, suggestion.values);
  return name === undefined ? undefined : `${suggestion.tag}\n${nameKey(name)}`;
};

/** Returns a suggestion with an update's values in place of its own. */
const withUpdate = (entity: Suggestion, update: Suggestion): Suggestion => {
  const replaced = new Set(Object.keys(update.values));
  const kept = Object.entries(entity.quotes ?? {}).filter(([field]) => !replaced.has(field));
  return {
    ...entity,
    values: { ...entity.values, ...update.values },
    quotes: { ...Object.fromEntries(kept), ...update.quotes },
  };
};

/** Returns each entity the person has, in the order they first accepted it. */
export const acceptedEntities = (state: DiscussionState): readonly DecidedSuggestion[] =>
  acceptedSuggestions(state)
    .toSorted((a, b) => a.decision.at.localeCompare(b.decision.at))
    .reduce<readonly DecidedSuggestion[]>((entities, accepted) => {
      const key = entityKey(state, accepted);
      const index =
        key === undefined ? -1 : entities.findIndex((entity) => entityKey(state, entity) === key);
      const entity = entities[index];
      return entity === undefined
        ? [...entities, accepted]
        : entities.with(index, {
            ...entity,
            suggestion: withUpdate(entity.suggestion, accepted.suggestion),
          });
    }, []);
