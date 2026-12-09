// The planner's data model as data, rendered into the MCP server's instructions (EPIC.md Milestone 5).
// It describes the model only, never the person or their content. Keeping it as data lets it grow
// later, for example with supertag schemas an agent can discover. Pure. Written here, so it meets the
// house's bar from birth.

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
    description: `The unit of content: text with an id and a type (${BLOCK_TYPES.join(', ')}).`,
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
      'A goal’s child blocks are linked work not yet on a day.',
      'Moving a block from a goal’s children onto a day keeps its goal link.',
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

export const renderInstructions = (model: readonly EntityType[] = PLANNER_MODEL): string =>
  [
    'A weekly planner and notebook.',
    ...model.map((entity) =>
      [`${entity.name}: ${entity.description}`, ...(entity.rules ?? [])].join(' '),
    ),
    ...GUIDELINES,
  ].join('\n');
