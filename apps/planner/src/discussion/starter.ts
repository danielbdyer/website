// The starter schema, used until the person chooses another (EPIC.md Phase 4). It is rough on purpose:
// a first set of tags to discuss with, to be changed once discussions show what fits. Its names are the
// person's to change.

import type { Schema } from './types';

const SUGGEST = `Block, in {place}:
{block}

Child blocks:
{children}

The week's intention: {intention}

Elsewhere in the planner, sharing words with this block:
{related}

Tags in this schema:
{tags}

Recent decisions on suggestions:
{decisions}

Suggest the tags that fit this block, with values for their fields. Suggest none if none fit. Suggest more than one where several would carry it further, and leave a field empty when the block doesn't say. Send them as one packet. For each value that comes from the block, quote the block's words it came from; leave a guess unquoted. To link a suggestion to another, or to something above, put that thing's name in a text field. Give each suggestion your confidence, from 0 to 1, that the person will accept it. The comment's text is one short question, for the empty field that would most help, or nothing. To look further, call find_related with any text, such as a suggestion's values.`;

const ASK = `Block, in {place}:
{block}

Child blocks:
{children}

The current week:
{week}

Ask one short question about this block that the person could answer in a sentence. Ask about what the block leaves out, not what it already says. Use plain words, as you would say it aloud, with no metaphor or flourish.`;

export const STARTER_SCHEMA: Schema = {
  id: 'v0',
  parent: null,
  note: 'The starter schema. Rough on purpose, to be changed.',
  tags: [
    {
      name: 'person',
      description: 'Someone the block is about or involves.',
      fields: [
        { name: 'name', description: 'Their name.', kind: 'text' },
        { name: 'relation', description: 'Who they are to the person.', kind: 'text' },
      ],
    },
    {
      name: 'thread',
      description: 'Something ongoing the block belongs to: a project, a concern or a practice.',
      fields: [
        { name: 'name', description: 'A short name for the thread.', kind: 'text' },
        {
          name: 'state',
          description: 'Where the thread is.',
          kind: 'choice',
          options: ['starting', 'alive', 'settling'],
        },
      ],
    },
    {
      name: 'question',
      description: 'A question the block holds, asked or not.',
      fields: [{ name: 'question', description: 'The question, in a few words.', kind: 'text' }],
    },
    {
      name: 'noticing',
      description: 'Something the person noticed in themselves.',
      fields: [
        {
          name: 'about',
          description: 'What it is about.',
          kind: 'choice',
          options: ['body', 'feeling', 'pattern', 'energy'],
        },
      ],
    },
  ],
  prompts: [
    {
      name: 'suggest',
      description: 'Suggest tags for a block, with field values.',
      template: SUGGEST,
    },
    { name: 'ask', description: 'Ask one question about a block.', template: ASK },
  ],
};
