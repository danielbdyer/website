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
      'A schema is never changed; a new one is written with it as its parent. When a block needs a tag or field the schema lacks, add it with add_to_schema: send only what is new. The planner adds it to the schema in use, as a new schema that is in use at once. define_schema writes a whole schema, every tag and prompt it has, and lists in removes anything of its parent it leaves out. That schema waits for the person to choose it. withdraw_schema takes back a schema you wrote that is waiting.',
    ],
  },
  {
    name: 'discussion',
    description:
      'A thread about one or more blocks, read with one schema. It holds comments, and a comment can carry suggestions: one tag with field values, or a plain point of words with no tag, for one block. A suggestion is also called a part or a point, and can name the point it sits under as its parent.',
    rules: [
      'list_new_blocks shows blocks no discussion is about yet. fill_prompt fills one of the schema’s prompts for a block. find_related shows the blocks, goals and accepted suggestions that share words with a block or any text; call it as often as you need while you write. query_points answers questions about what the person has: points of a tag, with field values that match (a value, words, or a range of dates, months or numbers), that link to a point, or that sit under a point, each with its links both ways.',
      'A comment that carries suggestions is a packet: the planner draws it for the person to decide in one look. Send structure, not a written reading. At most five suggestions in one packet; a long block becomes several packets, each quoting its own part. Suggest every entity that carries a block further, and only where a tag fits. A suggestion may leave fields empty; read_discussions shows which are empty.',
      'Five rules for a packet. 1. Quote: for each value that comes from the block, give in quotes the block’s words it came from. 2. Link by name: to link a part to another part, a point the person has or a goal, give that thing’s name in a link field, or a list of names (an id also works); the planner keeps each link by id and refuses a name that matches nothing. A text field also links by the names it holds. A part’s name is its first text field whose name ends in name, text or title. 3. Leave a guess unquoted: it is shown as inferred. 4. The comment’s text is one question of at most twelve words, for the empty field that would most help, or nothing. 5. Give each suggestion a confidence from 0 to 1 that the person will accept it; read_retrievals shows how past confidence matched their decisions.',
      'The answer to open_discussion and add_comment shows the packet as the person will see it. Read it: a link in a text field that is not drawn means a name does not match.',
      'When points gather several paragraphs, send them as one tree with propose_tree: a list of points, each naming its parent, with quotes and no block ids. The planner finds each point’s block, cuts the tree into packets of at most five points and writes them; the person answers them in any order. A point with the name of something the person has is an update: give only what changes, such as its parent. A point the person has stays where it was placed until they accept a move; an update with parent null moves a branch to the top, as a tree of its own, when it has grown in importance. A move leaves a reference, shown with ↗ in read_trees, in the place the point moved from. Write [[Name]] in any text to link to a point by name. read_trees shows the trees the person has.',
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
