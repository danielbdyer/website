// The planner's data model and the rules for how agents write, rendered into the MCP server's
// instructions (EPIC.md Milestone 5). It never describes the person or their content. Keeping it as data lets it grow
// later, for example with supertag schemas an agent can discover. Pure.

import { DAY_KEYS } from './blocks';
import { BLOCK_TYPES, PAGE_KINDS } from './edits';

export interface EntityType {
  readonly name: string;
  readonly description: string;
  readonly rules?: readonly string[];
}

export const PLANNER_MODEL: readonly EntityType[] = [
  {
    name: 'block',
    description: `One unit of content: text with an id and a type (${BLOCK_TYPES.join(', ')}).`,
    rules: [
      'A todo has a done state and an optional estimate in minutes.',
      'Any block can have child blocks, nested to any depth.',
      'A block can link to one goal by the goal’s id.',
    ],
  },
  {
    name: 'week',
    description: `The current week: a block list for each of ${DAY_KEYS.join(', ')}, plus an intention.`,
    rules: [
      'notes holds blocks with no day.',
      'Past weeks are archived and readable. The planner starts each new week itself and carries unfinished todos forward.',
    ],
  },
  {
    name: 'page',
    description: `A named page of blocks, of kind ${PAGE_KINDS.join(', ')}.`,
    rules: [
      'A journal page has one entry of blocks per date.',
      'A board page has columns of blocks.',
      'Any page can hold blocks scheduled on dates.',
    ],
  },
  {
    name: 'goal',
    description: 'A block of type goal on a page marked for goals.',
    rules: [
      'Blocks linked to a goal are listed under it wherever they are.',
      'A goal’s child blocks are work for that goal that is not on a day yet.',
      'Moving a block from a goal’s children onto a day keeps its goal link.',
    ],
  },
  {
    name: 'schema',
    description:
      'A set of tags, each with fields, and prompts, that agents read the planner with. read_schema shows the schema in use.',
    rules: [
      'A schema is never changed. define_schema adds a new one, and the person chooses which is in use.',
    ],
  },
  {
    name: 'discussion',
    description:
      'A thread about one or more blocks, read with one schema. It holds comments, and a comment can carry suggestions: one tag with field values, for one block.',
    rules: [
      'list_new_blocks shows blocks no discussion is about yet. fill_prompt fills one of the schema’s prompts for a block. find_related shows the blocks, goals and accepted suggestions that share words with a block or any text; call it as often as you need while you write.',
      'Suggest every entity that carries a block further. A suggestion may leave fields empty when the block doesn’t say; read_discussions shows which are empty.',
      'A comment that carries suggestions is your one reading of the block, written to the person: what you understood, in their terms; what each suggestion would record; any link the prompt’s related list or find_related shows; and at most one question, for the empty field that would most help it connect. One reading, not one per suggestion; a second reading, as its own comment, only when the block could mean clearly different things. Add nothing the block, the values and that list do not hold.',
      'Only the person decides on a suggestion (accepted, declined or later), in the planner. read_discussions shows their decisions and replies.',
    ],
  },
];

const GUIDELINES = [
  'Read before editing. Every block is shown with its id, and edits refer to blocks by id.',
  'Edits apply immediately on every device and are recorded as yours, with the reason you give.',
  'Text is plain text, not HTML or markdown.',
  'Only the current week has days. Put work for a later week on a page or under a goal, with its date in the text, and move it onto a day when that week starts.',
  'Mark a finished todo done rather than removing it.',
];

/** Rules for writing block text, comments and reasons, which the person reads (AGENTS.md directive 19). */
const WRITING = [
  'Everything you write is read by the person in their planner: block text, comments and reasons. Write it in plain, helpful language: ordinary words, the planner’s own terms, and short sentences that say what you mean.',
  'Avoid mannered or sententious prose. No aphorisms, no metaphor where a plain word will do, no closing flourish, and no "a noun, and the noun that verbs it" constructions.',
  'Ask a question the person can answer in a sentence. Write "Have you started writing it?", not "Is there a sentence of it already, or is it still before words?"',
  'Do not describe the person to themselves, and do not speak for them.',
];

export const renderInstructions = (model: readonly EntityType[] = PLANNER_MODEL): string =>
  [
    'A weekly planner and notebook.',
    ...model.map((entity) =>
      [`${entity.name}: ${entity.description}`, ...(entity.rules ?? [])].join(' '),
    ),
    ...GUIDELINES,
    ...WRITING,
  ].join('\n');
