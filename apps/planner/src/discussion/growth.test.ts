// Tests that an agent's addition to the schema in use is in use at once, and that any other new
// schema waits for the person (growth.ts, INV-PLN-019). Adding sends only what is new, and a whole
// schema that leaves out something of its parent is refused unless it lists it (INV-PLN-023).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { schemaChosenEvent, schemaDefinedEvent, type NewEvent } from '../log/events';
import { project } from '../log/project';
import { checkSchema } from './check';
import { fail } from './fail';
import { AGENT, december, logOf, PERSON } from './fixtures';
import { EMPTY_DISCUSSIONS, proposedSchema, schemaInUse } from './fold';
import { additionsOf, addsOnly, addToSchema, describeChange, leftOutOf } from './growth';
import { STARTER_SCHEMA } from './starter';
import type { Field, Schema, SchemaAdditions, Tag } from './types';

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

/** Returns what an agent sends to add a change to `base`: new tags whole, and for each of its tags
 *  only the new fields. */
const additionsFor = (base: Schema, { tags, fields }: Growth): SchemaAdditions => ({
  id: `${base.id}+`,
  note: 'Adds what a block needed.',
  tags: [
    ...base.tags.flatMap((tag, index) => {
      const names = fields[index] ?? [];
      return names.length === 0 ? [] : [{ name: tag.name, fields: names.map(field) }];
    }),
    ...tags.map((name) => ({ name, description: `A ${name}.`, fields: [field('name')] })),
  ],
  prompts: [],
});

const NOTHING_LEFT_OUT = { tags: [], fields: [], prompts: [] };

describe('adding to the schema in use (INV-PLN-023)', () => {
  it('keeps everything the schema had, adds what was sent, and is in use at once', () => {
    fc.assert(
      fc.property(growth.filter(addsSomething), (change) => {
        const next = addToSchema(STARTER_SCHEMA, additionsFor(STARTER_SCHEMA, change));
        expect(next).toEqual(withAdditions(STARTER_SCHEMA, change));
        expect(leftOutOf(STARTER_SCHEMA, next)).toEqual(NOTHING_LEFT_OUT);
        expect(checkSchema(EMPTY_DISCUSSIONS, next)).toBe(next);
        expect(inUseAfter([schemaDefinedEvent(AGENT, december(10), next)]).id).toBe(next.id);
      }),
    );
  });

  it('passes over what the schema has as it is, and refuses what changes it', () => {
    const tag = STARTER_SCHEMA.tags[0] ?? fail('The starter schema has tags.');
    const same = { name: tag.name, fields: tag.fields };
    const added = { name: 'decision', description: 'A choice.', fields: [field('name')] };
    const additionsWith = (tags: SchemaAdditions['tags']) => ({
      id: 'v1',
      note: 'More.',
      tags,
      prompts: [],
    });
    expect(addToSchema(STARTER_SCHEMA, additionsWith([same, added])).tags).toHaveLength(
      STARTER_SCHEMA.tags.length + 1,
    );
    expect(() => addToSchema(STARTER_SCHEMA, additionsWith([same]))).toThrow(/adds nothing/);
    const changed = {
      name: tag.name,
      fields: [{ ...field(tag.fields[0]?.name ?? 'x'), kind: 'number' as const }],
    };
    expect(() => addToSchema(STARTER_SCHEMA, additionsWith([changed]))).toThrow(/define_schema/);
    expect(() =>
      addToSchema(STARTER_SCHEMA, additionsWith([{ name: 'decision', fields: [] }])),
    ).toThrow(/description/);
  });
});

describe('a whole schema that leaves something out of its parent (INV-PLN-023)', () => {
  const names = STARTER_SCHEMA.tags.map(({ name }) => name);

  it('is refused unless removes lists what it leaves out', () => {
    fc.assert(
      fc.property(fc.subarray(names, { minLength: 1 }), (dropped) => {
        const next: Schema = {
          ...STARTER_SCHEMA,
          id: 'v1',
          parent: STARTER_SCHEMA.id,
          tags: STARTER_SCHEMA.tags.filter(({ name }) => !dropped.includes(name)),
        };
        expect(() => checkSchema(EMPTY_DISCUSSIONS, next)).toThrow(/leaves out .*add_to_schema/);
        expect(checkSchema(EMPTY_DISCUSSIONS, next, { tags: dropped })).toBe(next);
        expect(() =>
          checkSchema(EMPTY_DISCUSSIONS, next, { tags: [...dropped, 'nosuch'] }),
        ).toThrow(/removes lists nosuch/);
      }),
    );
  });

  it('says how many it leaves out when only new tags are sent', () => {
    const onlyNew: Schema = {
      id: 'v1',
      parent: STARTER_SCHEMA.id,
      note: 'Adds a decision.',
      tags: [{ name: 'decision', description: 'A choice.', fields: [field('name')] }],
      prompts: [],
    };
    const tags = String(STARTER_SCHEMA.tags.length);
    expect(() => checkSchema(EMPTY_DISCUSSIONS, onlyNew)).toThrow(
      new RegExp(`leaves out ${tags} tags .* of v0, its parent`, 'u'),
    );
    expect(describeChange(STARTER_SCHEMA, onlyNew)).toEqual([
      'Adds decision.',
      expect.stringMatching(new RegExp(`^Leaves out ${tags} tags`, 'u')),
    ]);
  });
});
