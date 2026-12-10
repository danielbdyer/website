// The MCP server's discussion tools (EPIC.md Phase 4, DECISIONS.md D-011). An agent reads the schema
// in use, finds blocks no discussion is about yet, fills a schema's prompt for a block, and opens a
// discussion with a comment and suggestions. Deciding on a suggestion and choosing a schema are left
// to the person, in the planner. Each change is appended by the PlannerRoom as one event by
// `agent:claude`, or by `agent:<name>` when the agent gives a name, with the agent's reason.

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DiscussionChange, DiscussionView } from '../src/discussion/changes';
import { fieldValue, promptShape, tagShape } from '../src/discussion/types';
import type { PlannerRoom } from './room';

type Room = DurableObjectStub<PlannerRoom>;

const reason = z.string().min(1).describe('Why this change is being made, in one sentence.');
const agent = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,30}$/, 'Use lowercase letters, digits and hyphens.')
  .optional()
  .describe('A name for the agent writing, such as claude-code or coach. Default: claude.');

const suggestionInput = z.object({
  block: z.string().describe('Id of one of the discussion’s blocks.'),
  tag: z.string().describe('A tag in the discussion’s schema.'),
  sentence: z
    .string()
    .describe(
      'Written to the person, in one to three plain sentences: what you understood, in their terms rather than the tag’s name and with every value; then the one empty field that would most help it connect to the rest, asked as a question; and a link to something in the prompt’s related list when one fits. Such as "It sounds like you want to begin a morning practice, so that you can design it. How often do you picture doing it?" Add nothing the block, the values and the related list do not hold.',
    ),
  values: z
    .record(z.string(), fieldValue)
    .optional()
    .describe('Field values by field name. A date is yyyy-mm-dd; a choice is one of its options.'),
});

const suggestions = z
  .array(suggestionInput)
  .optional()
  .describe('Tags suggested for the discussion’s blocks. The person decides on each one.');

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

const toolResult = (text: string, isError = false) => ({
  content: [{ type: 'text' as const, text }],
  ...(isError ? { isError } : {}),
});

const runRoomCall = async (call: () => Promise<string>) => {
  try {
    return toolResult(await call());
  } catch (error) {
    return toolResult(error instanceof Error ? error.message : String(error), true);
  }
};

const withValues = (list: z.infer<typeof suggestions>) =>
  (list ?? []).map(({ block, tag, sentence, values }) => ({
    block,
    tag,
    sentence,
    values: values ?? {},
  }));

const registerReadTools = (server: McpServer, room: Room) => {
  const read = (view: DiscussionView) => runRoomCall(() => room.readDiscussions(view));
  server.registerTool(
    'read_schema',
    {
      title: 'Read schema',
      description:
        'Shows the schema in use, each tag with its fields and each prompt with the variables it uses. Also lists the other schemas.',
      annotations: READ_ONLY,
    },
    () => read({ kind: 'schema' }),
  );
  server.registerTool(
    'list_new_blocks',
    {
      title: 'List new blocks',
      description:
        'Blocks the person wrote that no discussion is about yet, newest first, with their ids.',
      annotations: READ_ONLY,
    },
    () => read({ kind: 'new-blocks' }),
  );
  server.registerTool(
    'fill_prompt',
    {
      title: 'Fill prompt',
      description:
        'Fill one of a schema’s prompts for one block, with the block, where it is, its child blocks, the week, the person’s recent decisions and what shares words with it. Then follow the filled prompt.',
      inputSchema: {
        prompt: z.string().describe('The prompt’s name, from read_schema.'),
        block: z.string().describe('Block id.'),
        schema: z.string().optional().describe('Schema id. Default: the schema in use.'),
      },
      annotations: READ_ONLY,
    },
    (request) => read({ kind: 'prompt', request }),
  );
  server.registerTool(
    'find_related',
    {
      title: 'Find related',
      description:
        'Blocks, goals and suggestions the person accepted that share words with a block or with any text you give, most first, at most eight. A word counts for more the fewer texts hold it. Call it as often as you need while you write, such as with a suggestion’s values, to find what it links to.',
      inputSchema: {
        block: z
          .string()
          .optional()
          .describe(
            'Block id. Its text is used. The list leaves out this block and the blocks under it.',
          ),
        text: z.string().optional().describe('Any text, such as a suggestion’s values.'),
      },
      annotations: READ_ONLY,
    },
    (request) => read({ kind: 'related', request }),
  );
  server.registerTool(
    'read_discussions',
    {
      title: 'Read discussions',
      description:
        'Discussions with something said in the last fourteen days, newest first: their blocks, comments, suggestions with the fields that have no value yet, and the person’s decisions.',
      inputSchema: { all: z.boolean().optional().describe('Every discussion, however old.') },
      annotations: READ_ONLY,
    },
    ({ all }) => read({ kind: 'discussions', all: all ?? false }),
  );
};

const registerWriteTools = (server: McpServer, room: Room) => {
  const discuss = (change: DiscussionChange, why: string, name: string | undefined) =>
    runRoomCall(() => room.discuss(change, why, name));
  server.registerTool(
    'open_discussion',
    {
      title: 'Open discussion',
      description:
        'Open a discussion about one or more blocks, with a comment: at most one short question, and suggested tags with field values. The person answers in the planner.',
      inputSchema: {
        blocks: z.array(z.string()).min(1).describe('Ids of the blocks the discussion is about.'),
        text: z
          .string()
          .describe(
            'The comment, in plain words: at most one short question the person can answer in a sentence. Can be empty when there are suggestions.',
          ),
        suggestions,
        schema: z.string().optional().describe('Schema id. Default: the schema in use.'),
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ blocks, text, suggestions: list, schema, reason: why, agent: name }) =>
      discuss(
        { kind: 'open-discussion', input: { blocks, text, suggestions: withValues(list), schema } },
        why,
        name,
      ),
  );
  server.registerTool(
    'add_comment',
    {
      title: 'Add comment',
      description:
        'Add a comment to a discussion, such as a reply to the person. It can carry suggestions.',
      inputSchema: {
        discussion: z.string().describe('Discussion id.'),
        text: z.string().describe('The comment, in plain words.'),
        suggestions,
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ discussion, text, suggestions: list, reason: why, agent: name }) =>
      discuss(
        { kind: 'add-comment', discussion, input: { text, suggestions: withValues(list) } },
        why,
        name,
      ),
  );
  server.registerTool(
    'define_schema',
    {
      title: 'Define schema',
      description:
        'Define a new schema: tags with fields, and prompts. A schema is never changed: define a new one with the current one as its parent. The person chooses which schema is in use.',
      inputSchema: {
        id: z.string().min(1).describe('A new id, such as v1.'),
        parent: z.string().nullable().describe('The id of the schema this one changes, or null.'),
        note: z.string().describe('What changed from the parent, and why.'),
        tags: z.array(tagShape),
        prompts: z.array(promptShape),
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ reason: why, agent: name, ...schema }) =>
      discuss({ kind: 'define-schema', schema }, why, name),
  );
};

export const registerDiscussionTools = (server: McpServer, room: Room): void => {
  registerReadTools(server, room);
  registerWriteTools(server, room);
};
