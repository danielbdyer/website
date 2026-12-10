// Tells an addition to the schema in use from a proposal (EPIC.md Phase 4, "The schema grows"). Danny:
// "If you need more entities or more fields the constant process should be an agent can propose them
// and add them." An addition is in use from its definition. A proposal waits for the person's choice
// (INV-PLN-019). Pure.

import { deepEqual } from '../log/ops';
import type { Field, Prompt, Schema, Tag } from './types';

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
