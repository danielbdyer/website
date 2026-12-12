// Tells an addition to the schema in use from a proposal (EPIC.md Phase 4, "The schema grows"). Danny:
// "If you need more entities or more fields the constant process should be an agent can propose them
// and add them." An addition is in use from its definition. A proposal waits for the person's choice
// (INV-PLN-019). An agent sends only what it adds, and addToSchema writes the whole schema. leftOutOf
// finds what a schema leaves out of its parent, which define_schema refuses unless the agent lists it
// (EPIC.md Phase 4, "Adding to a schema, links by id, and queries"; INV-PLN-023). Pure.

import { deepEqual } from '../log/ops';
import { fail } from './fail';
import type { Field, Prompt, Schema, SchemaAdditions, Tag, TagAddition } from './types';

const keepsAll = <T>(before: readonly T[], after: readonly T[]): boolean =>
  before.every((one) => after.some((other) => deepEqual(one, other)));

const keepsTag =
  (after: readonly Tag[]) =>
  ({ fields, ...rest }: Tag): boolean => {
    const kept = after.find((tag) => tag.name === rest.name);
    return (
      kept !== undefined &&
      deepEqual({ ...kept, fields: [] }, { ...rest, fields: [] }) &&
      keepsAll<Field>(fields, kept.fields)
    );
  };

const sizeOf = (schema: Schema): number =>
  schema.tags.reduce((sum, tag) => sum + 1 + tag.fields.length, schema.prompts.length);

/** Returns why `next` is a proposal that waits for the person's choice, or undefined when it is an
 *  addition to `base`: a child of it that keeps each of its tags, fields and prompts as they were
 *  and adds at least one. */
export const proposalReason = (base: Schema, next: Schema): string | undefined => {
  if (next.parent !== base.id) return `its parent is not ${base.id}, the schema in use`;
  if (!base.tags.every(keepsTag(next.tags)) || !keepsAll<Prompt>(base.prompts, next.prompts))
    return `it changes or removes something in ${base.id}, the schema in use`;
  if (sizeOf(next) <= sizeOf(base)) return `it adds nothing to ${base.id}, the schema in use`;
  return undefined;
};

/** True when `next` is an addition to `base`, in use from its definition (INV-PLN-019). */
export const addsOnly = (base: Schema, next: Schema): boolean =>
  proposalReason(base, next) === undefined;

const newFields =
  (base: Schema) =>
  (tag: Tag): readonly string[] => {
    const before = base.tags.find(({ name }) => name === tag.name);
    if (before === undefined) return [tag.name];
    return tag.fields.flatMap(({ name }) =>
      before.fields.some((field) => field.name === name) ? [] : [`${tag.name}.${name}`],
    );
  };

/** Returns what `next` adds to `base`: the names of its new tags, its new fields as tag.field, and
 *  its new prompts. */
export const additionsOf = (base: Schema, next: Schema): readonly string[] => [
  ...next.tags.flatMap(newFields(base)),
  ...next.prompts.flatMap(({ name }) =>
    base.prompts.some((prompt) => prompt.name === name) ? [] : [`the prompt ${name}`],
  ),
];

/** What a schema leaves out of its parent: tags, fields as Tag.field of the tags it keeps, and
 *  prompts. */
export interface LeftOut {
  readonly tags: readonly string[];
  readonly fields: readonly string[];
  readonly prompts: readonly string[];
}

const missingFrom = <T extends { readonly name: string }>(
  before: readonly T[],
  after: readonly T[],
): readonly string[] =>
  before.flatMap(({ name }) => (after.some((one) => one.name === name) ? [] : [name]));

/** Returns what `next` leaves out of `parent`. */
export const leftOutOf = (parent: Schema, next: Schema): LeftOut => ({
  tags: missingFrom(parent.tags, next.tags),
  fields: parent.tags.flatMap((tag) => {
    const kept = next.tags.find(({ name }) => name === tag.name);
    return kept === undefined
      ? []
      : missingFrom(tag.fields, kept.fields).map((name) => `${tag.name}.${name}`);
  }),
  prompts: missingFrom(parent.prompts, next.prompts),
});

/** Returns how many names a list holds, with the word for one of them, such as 3 tags. */
const countOf = (names: readonly string[], word: string): string =>
  `${String(names.length)} ${word}${names.length === 1 ? '' : 's'}`;

/** Returns a few of a list's names, such as "Person, Place and 3 more". */
const someOf = (names: readonly string[]): string =>
  names.length <= 3
    ? names.join(', ')
    : `${names.slice(0, 3).join(', ')} and ${String(names.length - 3)} more`;

/** Describes what a schema leaves out, such as "36 tags (Person, Place, Event and 33 more)", or
 *  returns undefined when it leaves out nothing. */
export const describeLeftOut = (left: LeftOut): string | undefined => {
  const parts = [
    [left.tags, 'tag'],
    [left.fields, 'field'],
    [left.prompts, 'prompt'],
  ] as const;
  const described = parts.flatMap(([names, word]) =>
    names.length === 0 ? [] : [`${countOf(names, word)} (${someOf(names)})`],
  );
  return described.length === 0 ? undefined : described.join(', ');
};

/** Returns a list with an addition, refusing one with the name of an item the list has unless it is
 *  the same. `what` names the item in the refusal, such as "Tag Person has a field". */
const withNew = <T extends { readonly name: string }>(
  list: readonly T[],
  added: readonly T[],
  what: (item: T) => string,
): readonly T[] =>
  added.reduce<readonly T[]>((all, item) => {
    const same = all.find(({ name }) => name === item.name);
    if (same === undefined) return [...all, item];
    if (deepEqual(same, item)) return all;
    return fail(
      `${what(same)} named ${item.name} that is not the same as the one you sent. To change it, write a whole schema with define_schema.`,
    );
  }, list);

/** Returns a tag with a tag addition's new fields added. */
const withNewFields = (tag: Tag, addition: TagAddition): Tag => {
  if (addition.description !== undefined && addition.description !== tag.description)
    fail(
      `Tag ${tag.name} has the description "${tag.description}". Leave out the description to add fields to it. To change it, write a whole schema with define_schema.`,
    );
  return {
    ...tag,
    fields: withNew(tag.fields, addition.fields, () => `Tag ${tag.name} has a field`),
  };
};

/** Returns the tags of `base` with the additions: new fields added to its tags, and new tags added
 *  after them. */
const withTagAdditions = (
  base: readonly Tag[],
  additions: readonly TagAddition[],
): readonly Tag[] =>
  additions.reduce<readonly Tag[]>((tags, addition) => {
    const index = tags.findIndex(({ name }) => name === addition.name);
    const tag = tags[index];
    if (tag !== undefined) return tags.with(index, withNewFields(tag, addition));
    const description =
      addition.description ??
      fail(`Give the new tag ${addition.name} a description: what it is for.`);
    return [...tags, { name: addition.name, description, fields: addition.fields }];
  }, base);

/** Returns `base` with what an agent adds to it: a new schema whose parent is `base`. Refuses an
 *  addition that changes something in `base` or adds nothing to it. */
export const addToSchema = (base: Schema, additions: SchemaAdditions): Schema => {
  const schema: Schema = {
    id: additions.id,
    parent: base.id,
    note: additions.note,
    tags: withTagAdditions(base.tags, additions.tags),
    prompts: withNew(base.prompts, additions.prompts, () => `${base.id} has a prompt`),
  };
  if (additionsOf(base, schema).length === 0)
    fail(`This adds nothing to ${base.id}: it has every tag, field and prompt you sent.`);
  return schema;
};

/** Describes for the person how `next` differs from `base`: what it adds and what it leaves out. */
export const describeChange = (base: Schema, next: Schema): readonly string[] => {
  const added = additionsOf(base, next);
  const left = describeLeftOut(leftOutOf(base, next));
  return [
    ...(added.length === 0 ? [] : [`Adds ${added.join(', ')}.`]),
    ...(left === undefined ? [] : [`Leaves out ${left}.`]),
  ];
};
