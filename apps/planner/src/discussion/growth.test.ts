// Tests that an agent's addition to the schema in use is in use at once, and that any other new
// schema waits for the person (growth.ts, INV-PLN-019).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { schemaChosenEvent, schemaDefinedEvent, type NewEvent } from '../log/events';
import { project } from '../log/project';
import { AGENT, december, logOf, PERSON } from './fixtures';
import { proposedSchema, schemaInUse } from './fold';
import { additionsOf, addsOnly } from './growth';
import { STARTER_SCHEMA } from './starter';
import type { Field, Schema, Tag } from './types';

const word = fc.stringMatching(/^[a-z]{1,8}$/u);
const field = (name: string): Field => ({ name, description: `The ${name}.`, kind: 'text' });

/** New tag names, and new field names for each tag of the starter schema. */
interface Growth {
  readonly tags: readonly string[];
  readonly fields: readonly (readonly string[])[];
}

/** New tag names and, for each tag of the starter schema, new field names: none of them taken. */
const growth: fc.Arbitrary<Growth> = fc.record({
  tags: fc.uniqueArray(
    word.map((name) => `new${name}`),
    { maxLength: 3 },
  ),
  fields: fc.array(
    fc.uniqueArray(
      word.map((name) => `more${name}`),
      { maxLength: 2 },
    ),
    {
      minLength: STARTER_SCHEMA.tags.length,
      maxLength: STARTER_SCHEMA.tags.length,
    },
  ),
});

const withAdditions = (base: Schema, { tags, fields }: Growth): Schema => ({
  ...base,
  id: `${base.id}+`,
  parent: base.id,
  note: 'Adds what a block needed.',
  tags: [
    ...base.tags.map((tag, index) => ({
      ...tag,
      fields: [...tag.fields, ...(fields[index] ?? []).map(field)],
    })),
    ...tags.map((name): Tag => ({ name, description: `A ${name}.`, fields: [field('name')] })),
  ],
});

const addsSomething = (change: Growth): boolean =>
  change.tags.length > 0 || change.fields.some((names) => names.length > 0);

const inUseAfter = (events: readonly NewEvent[]) => schemaInUse(project(logOf(events)).discussions);

describe('an addition to the schema in use', () => {
  it('is in use as soon as an agent defines it, and lists what it adds', () => {
    fc.assert(
      fc.property(growth.filter(addsSomething), (change) => {
        const next = withAdditions(STARTER_SCHEMA, change);
        expect(addsOnly(STARTER_SCHEMA, next)).toBe(true);
        expect(inUseAfter([schemaDefinedEvent(AGENT, december(10), next)]).id).toBe(next.id);
        expect(additionsOf(STARTER_SCHEMA, next)).toHaveLength(
          change.tags.length + change.fields.flat().length,
        );
      }),
    );
  });

  it('builds on an addition before it', () => {
    const first = withAdditions(STARTER_SCHEMA, { tags: ['decision'], fields: [] });
    const second = withAdditions(first, { tags: ['option'], fields: [] });
    const events = [
      schemaDefinedEvent(AGENT, december(10), first),
      schemaDefinedEvent(AGENT, december(10, 10), second),
    ];
    expect(inUseAfter(events).id).toBe(second.id);
  });
});

describe('a schema that is not an addition', () => {
  const added = withAdditions(STARTER_SCHEMA, { tags: ['decision'], fields: [] });
  const changes: Readonly<Record<string, Schema>> = {
    'removes a tag': { ...added, tags: added.tags.slice(1) },
    'removes a field': {
      ...added,
      tags: added.tags.map((tag, index) =>
        index === 0 ? { ...tag, fields: tag.fields.slice(1) } : tag,
      ),
    },
    'rewords a field': {
      ...added,
      tags: added.tags.map((tag, index) =>
        index === 0
          ? { ...tag, fields: tag.fields.map((one) => ({ ...one, description: 'Reworded.' })) }
          : tag,
      ),
    },
    'drops a prompt': { ...added, prompts: added.prompts.slice(1) },
    'has another parent': { ...added, parent: 'elsewhere' },
    'adds nothing': { ...STARTER_SCHEMA, id: 'same', parent: STARTER_SCHEMA.id },
  };

  it.each(Object.entries(changes))('waits for the person when it %s', (_, schema) => {
    expect(addsOnly(STARTER_SCHEMA, schema)).toBe(false);
    const state = project(logOf([schemaDefinedEvent(AGENT, december(10), schema)])).discussions;
    expect(schemaInUse(state).id).toBe(STARTER_SCHEMA.id);
    expect(proposedSchema(state)?.id).toBe(schema.id);
  });

  it('is in use once the person chooses it', () => {
    const schema = changes['removes a tag'] ?? STARTER_SCHEMA;
    const events = [
      schemaDefinedEvent(AGENT, december(10), schema),
      schemaChosenEvent(PERSON, december(10, 10), schema.id),
    ];
    expect(inUseAfter(events).id).toBe(schema.id);
  });
});
