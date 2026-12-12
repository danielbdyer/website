// Property tests: the discussion machinery holds for any schema (INV-PLN-010), and discussions never
// change the planner document (INV-PLN-011).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  changedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  schemaChosenEvent,
  schemaDefinedEvent,
  seededEvent,
  type NewEvent,
} from '../log/events';
import { project } from '../log/project';
import { checkSchema, discussionOpening, type SuggestionInput } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS, schemaInUse, suggestionsOf } from './fold';
import { PROMPT_VARIABLES } from './prompts';
import type { Field, InputValue, Schema, Tag } from './types';

const word = fc.stringMatching(/^[a-z]{1,8}$/);

const fieldOf = (name: string): fc.Arbitrary<Field> =>
  fc.oneof(
    fc
      .constantFrom('text' as const, 'number' as const, 'date' as const)
      .map((kind) => ({ name, description: '', kind })),
    fc.uniqueArray(word, { minLength: 1, maxLength: 4 }).map((options) => ({
      name,
      description: '',
      kind: 'choice' as const,
      options,
    })),
  );

const tagOf = (name: string): fc.Arbitrary<Tag> =>
  fc
    .uniqueArray(word, { maxLength: 4 })
    .chain((names) => fc.tuple(...names.map(fieldOf)))
    .map((fields) => ({ name, description: '', fields }));

const template = fc
  .array(fc.constantFrom(...PROMPT_VARIABLES), { maxLength: 4 })
  .map((names) => ['Read', ...names.map((name) => `{${name}}`)].join(' '));

const schemaArbitrary: fc.Arbitrary<Schema> = fc.record({
  id: fc.stringMatching(/^s[a-z0-9]{1,6}$/),
  parent: fc.constant(null),
  note: fc.string(),
  tags: fc
    .uniqueArray(word, { minLength: 1, maxLength: 5 })
    .chain((names) => fc.tuple(...names.map(tagOf))),
  prompts: fc
    .uniqueArray(word, { maxLength: 3 })
    .chain((names) =>
      fc.tuple(
        ...names.map((name) => template.map((text) => ({ name, description: '', template: text }))),
      ),
    ),
});

/** A value for a field. The schemas here have no link fields; links.test.ts checks those. */
const valueFor = (field: Field): fc.Arbitrary<InputValue> => {
  switch (field.kind) {
    case 'text':
    case 'link': {
      return word;
    }
    case 'number': {
      return fc.integer();
    }
    case 'date': {
      return fc
        .date({ min: new Date('2000-01-01'), max: new Date('2099-12-31'), noInvalidDate: true })
        .map((date) => date.toISOString().slice(0, 10));
    }
    case 'choice': {
      return fc.constantFrom(...(field.options ?? []));
    }
  }
};

/** A value of the wrong kind for the field. Names are at most eight letters, so no option is eleven. */
const WRONG_VALUE: Readonly<Record<Field['kind'], InputValue>> = {
  text: 42,
  number: 'many',
  date: 'tomorrow',
  choice: 'notanoption',
  link: 42,
};

const suggestionFor = (tag: Tag): fc.Arbitrary<SuggestionInput> =>
  fc
    .subarray([...tag.fields])
    .chain((fields) =>
      fc.tuple(
        ...fields.map((field) => valueFor(field).map((value) => [field.name, value] as const)),
      ),
    )
    .chain((entries) =>
      fc.double({ min: 0, max: 1, noNaN: true }).map((confidence) => ({
        block: 'b1',
        tag: tag.name,
        values: Object.fromEntries(entries),
        confidence,
      })),
    );

const schemaWithSuggestions = schemaArbitrary.chain((schema) =>
  fc.tuple(
    fc.constant(schema),
    fc.array(fc.constantFrom(...schema.tags).chain(suggestionFor), { minLength: 1, maxLength: 4 }),
  ),
);

const stateWith = (schema: Schema) =>
  project(
    logOf([
      schemaDefinedEvent(AGENT, december(1), schema),
      schemaChosenEvent(PERSON, december(1), schema.id),
    ]),
  ).discussions;

const open = (schema: Schema, suggestions: readonly SuggestionInput[]) =>
  discussionOpening(
    planner(),
    stateWith(schema),
    { blocks: ['b1'], text: 'Why?', suggestions },
    newId,
  );

describe('the machinery, for any schema (INV-PLN-010)', () => {
  it('accepts the schema, and a discussion whose suggestions fit it, and folds them', () => {
    fc.assert(
      fc.property(schemaWithSuggestions, ([schema, suggestions]) => {
        expect(checkSchema(EMPTY_DISCUSSIONS, schema)).toBe(schema);
        const state = stateWith(schema);
        expect(schemaInUse(state).id).toBe(schema.id);
        const opening = open(schema, suggestions);
        expect(opening.schema).toBe(schema.id);
        const after = project(logOf([discussionOpenedEvent(AGENT, december(2), opening)]), {
          ...project([]),
          discussions: state,
        });
        const discussion = after.discussions.discussions[opening.discussion];
        expect(
          discussion && suggestionsOf(discussion).map(({ tag, values }) => ({ tag, values })),
        ).toEqual(suggestions.map(({ tag, values }) => ({ tag, values })));
      }),
      { numRuns: 60 },
    );
  });

  it('refuses a tag the schema does not have, and a value of the wrong kind', () => {
    fc.assert(
      fc.property(schemaArbitrary, (schema) => {
        expect(() =>
          open(schema, [{ block: 'b1', tag: 'notatagname', values: {}, confidence: 0.5 }]),
        ).toThrow(/has no tag/);
        schema.tags.forEach((tag) => {
          tag.fields.forEach((field) => {
            const values = { [field.name]: WRONG_VALUE[field.kind] };
            expect(() =>
              open(schema, [{ block: 'b1', tag: tag.name, values, confidence: 0.5 }]),
            ).toThrow(/must be/);
          });
        });
      }),
      { numRuns: 60 },
    );
  });
});

const edit = (text: string): NewEvent =>
  changedEvent(PERSON, december(3), [{ op: 'set', path: ['week', 'intention'], value: text }]);

describe('discussions and the document (INV-PLN-011)', () => {
  it('leaves the document as the log without its discussion events would', () => {
    fc.assert(
      fc.property(
        schemaWithSuggestions,
        fc.array(word, { minLength: 1, maxLength: 5 }),
        ([schema, suggestions], texts) => {
          const opening = open(schema, suggestions);
          const discussionEvents = [
            schemaDefinedEvent(AGENT, december(2), schema),
            discussionOpenedEvent(AGENT, december(2), opening),
            discussionDecidedEvent(
              PERSON,
              december(3),
              opening.discussion,
              opening.comment.suggestions[0]?.id ?? '',
              'accepted',
            ),
          ];
          const documentEvents = [seededEvent(PERSON, december(1), planner()), ...texts.map(edit)];
          const mixed = documentEvents.flatMap((event, index) => [
            event,
            ...(index === 0 ? discussionEvents : []),
          ]);
          expect(project(logOf(mixed)).document).toEqual(project(logOf(documentEvents)).document);
        },
      ),
      { numRuns: 40 },
    );
  });

  it('projects the same state from a checkpoint as from the start', () => {
    fc.assert(
      fc.property(schemaWithSuggestions, fc.nat({ max: 3 }), ([schema, suggestions], cut) => {
        const opening = open(schema, suggestions);
        const log = logOf([
          seededEvent(PERSON, december(1), planner()),
          schemaDefinedEvent(AGENT, december(2), schema),
          discussionOpenedEvent(AGENT, december(2), opening),
          edit('Slower mornings'),
        ]);
        expect(project(log.slice(cut), project(log.slice(0, cut)))).toEqual(project(log));
      }),
      { numRuns: 40 },
    );
  });
});
