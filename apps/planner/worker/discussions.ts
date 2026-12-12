// The MCP server's discussion tools (EPIC.md Phase 4, DECISIONS.md D-011). An agent reads the schema
// in use, finds blocks no discussion is about yet, fills a schema's prompt for a block, and opens a
// discussion with a comment and suggestions, or proposes a tree of points. Deciding on a suggestion and choosing a schema are left
// to the person, in the planner. The PlannerRoom appends each change's events, by `agent:claude`, or
// by `agent:<name>` when the agent gives a name, with the agent's reason.

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DiscussionChange, DiscussionView } from '../src/discussion/changes';
import { PACKET } from '../src/discussion/packet';
import { QUERY } from '../src/discussion/query';
import { RELATED } from '../src/discussion/related';
import {
  inputValue,
  promptShape,
  removalsShape,
  tagAdditionShape,
  tagShape,
} from '../src/discussion/types';
import type { PlannerRoom } from './room';

type Room = DurableObjectStub<PlannerRoom>;

const reason = z.string().min(1).describe('Why this change is being made, in one sentence.');
/** A discussion by its number, which an agent may send as a number, or by its id. */
const discussionRef = z.union([z.string().min(1), z.number().int().positive()]);
const agent = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,30}$/, 'Use lowercase letters, digits and hyphens.')
  .optional()
  .describe('A name for the agent writing, such as claude-code or coach. Default: claude.');

const tag = z
  .string()
  .optional()
  .describe('A tag in the discussion’s schema. Leave it out for a plain point: words with no tag.');
const values = z
  .record(z.string(), inputValue)
  .optional()
  .describe(
    'Field values by field name. A plain point has one value, text: its words. A date is yyyy-mm-dd; a choice is one of its options. A link field takes the name of what it links to, or a list of names: another point of this packet or tree, a point the person has, or a goal. Write "Name #Tag" when two points share a name, or give the id. The planner keeps each link by id and refuses a name that matches nothing. A text field can also link by name: names separated by commas, or [[Name]] anywhere in it.',
  );
const quotes = z
  .record(z.string(), z.string())
  .optional()
  .describe(
    'For each value that came from the person, their words it came from, by field name: words from any of the discussion’s blocks, or in add_comment, from their replies and revisions in the discussion. Leave a guessed value unquoted: it is shown as inferred.',
  );
const confidence = z
  .number()
  .min(0)
  .max(1)
  .describe('How likely you think the person is to accept this suggestion, from 0 to 1.');
const parent = z
  .string()
  .nullable()
  .optional()
  .describe(
    'The name of the point this one sits under: another part of this packet, a part of an earlier packet in the discussion, or something the person has. In an update, null moves the point to the top, where it is the root of a tree of its own.',
  );

const suggestionInput = z.object({
  block: z
    .string()
    .describe(
      'Id of the block the suggestion is for. In add_comment it can be a block the discussion is not about yet: the comment brings it in.',
    ),
  tag,
  values,
  parent,
  quotes,
  confidence,
});

const pointInput = z.object({
  block: z
    .string()
    .optional()
    .describe(
      'Id of the block the point is for. Default: the block holding its first quote, or else its parent’s block.',
    ),
  tag,
  values,
  parent: z
    .string()
    .nullable()
    .optional()
    .describe(
      'The name of the point it sits under: another point of the tree, or for a top point, something the person has. In an update, null moves the point to the top, where it is the root of a tree of its own.',
    ),
  quotes,
  confidence,
});

const suggestions = z
  .array(suggestionInput)
  .max(PACKET.parts)
  .optional()
  .describe(
    `The packet’s parts: at most ${PACKET.parts} points, tagged or plain, for the discussion’s blocks. The person decides on each one.`,
  );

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

const withValues = <T extends { readonly values?: z.infer<typeof values> }>(
  list: readonly T[] | undefined,
) => (list ?? []).map((suggestion) => ({ ...suggestion, values: suggestion.values ?? {} }));

const registerReadTools = (server: McpServer, room: Room) => {
  const read = (view: DiscussionView) => runRoomCall(() => room.readDiscussions(view));
  server.registerTool(
    'read_schema',
    {
      title: 'Read schema',
      description:
        'Shows the schema in use: each tag with its fields, and each prompt with the variables it uses and its template in full. Also lists the other schemas, and which one is waiting for the person to choose it.',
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
    'read_discussions',
    {
      title: 'Read discussions',
      description:
        'Discussions with something said in the last fourteen days, newest first, each with its number: their blocks and comments, each packet drawn as the person sees it with its number, such as 7.2, and each suggestion’s id, decision and fields that have no value yet. A revised suggestion shows the person’s words; answer it with a new packet.',
      inputSchema: { all: z.boolean().optional().describe('Every discussion, however old.') },
      annotations: READ_ONLY,
    },
    ({ all }) => read({ kind: 'discussions', all: all ?? false }),
  );
  server.registerTool(
    'read_trees',
    {
      title: 'Read trees',
      description:
        'The trees of points the person has accepted, each as a page named for its top point, with the points under it as an outline. Each point shows its tag as #Tag and its values. A line with ↗ is a reference: the point lives elsewhere, as the line says, and was moved from there. Points whose parent the person doesn’t have yet are listed after the trees.',
      annotations: READ_ONLY,
    },
    () => read({ kind: 'trees' }),
  );
};

const fieldCondition = z.object({
  field: z.string().describe('The field’s name.'),
  is: z
    .union([z.string(), z.number()])
    .optional()
    .describe('The value. For a link field, the name or id of what it links to.'),
  has: z.string().optional().describe('Words the value holds.'),
  from: z
    .union([z.string(), z.number()])
    .optional()
    .describe('The first date (yyyy-mm-dd), month (yyyy-mm) or number the value may be.'),
  to: z
    .union([z.string(), z.number()])
    .optional()
    .describe('The last date, month or number the value may be. A month takes in all its days.'),
});

/** Registers the tools that answer questions about what the person has. */
const registerFindTools = (server: McpServer, room: Room) => {
  server.registerTool(
    'find_related',
    {
      title: 'Find related',
      description:
        'Blocks, goals and suggestions the person accepted that share words with a block or with any text you give, most first: eight, or as many as you give in limit, at most thirty. A word counts for more the fewer texts hold it. Call it as often as you need while you write, such as with a suggestion’s values, to find what it links to.',
      inputSchema: {
        block: z
          .string()
          .optional()
          .describe(
            'Block id. Its text is used. The list leaves out this block and the blocks under it.',
          ),
        text: z.string().optional().describe('Any text, such as a suggestion’s values.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(RELATED.limit)
          .optional()
          .describe('How many to list. Default: eight.'),
      },
      annotations: READ_ONLY,
    },
    (request) => runRoomCall(() => room.readDiscussions({ kind: 'related', request })),
  );
  server.registerTool(
    'query_points',
    {
      title: 'Query points',
      description:
        'Lists the points the person has that meet every condition you give: a tag, field values, what they link to, and the point they sit under. With no conditions, lists every point. Each point shows its tag and id, the points above it, its values, the points it links to, the points that link to it, and names in its text fields that look meant as links but match nothing. To ask which points of one tag feed points of another, query the first tag and read each point’s links.',
      inputSchema: {
        tag: z.string().optional().describe('Only points of this tag.'),
        where: z
          .array(fieldCondition)
          .optional()
          .describe('Conditions on field values, each of which a point must meet.'),
        links_to: z
          .string()
          .optional()
          .describe('Only points that link to this point or goal, by name, "Name #Tag" or id.'),
        under: z
          .string()
          .optional()
          .describe('Only points under this point, at any depth, by name, "Name #Tag" or id.'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(QUERY.limit)
          .optional()
          .describe(`How many to list. Default: ${String(QUERY.most)}.`),
      },
      annotations: READ_ONLY,
    },
    ({ tag, where, links_to: linksTo, under, limit }) =>
      runRoomCall(() =>
        room.readDiscussions({
          kind: 'query',
          request: { tag, where, linksTo, under, limit },
        }),
      ),
  );
};

/** Returns a function that sends a change to the room and returns its summary as a tool result. */
const discussIn =
  (room: Room) => (change: DiscussionChange, why: string, name: string | undefined) =>
    runRoomCall(() => room.discuss(change, why, name));

const registerWriteTools = (server: McpServer, room: Room) => {
  const discuss = discussIn(room);
  server.registerTool(
    'open_discussion',
    {
      title: 'Open discussion',
      description:
        'Open a discussion about one or more blocks. With suggestions, the comment is a packet: the planner draws it for the person, with their words marked, and returns the drawing so you can check it. The person answers in the planner.',
      inputSchema: {
        blocks: z.array(z.string()).min(1).describe('Ids of the blocks the discussion is about.'),
        text: z
          .string()
          .describe(
            `With suggestions: one question of at most ${PACKET.questionWords} words, for the empty field that would most help, or nothing. Without suggestions: one short question the person can answer in a sentence. Plain words.`,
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
        'Add a comment to a discussion, such as a reply to the person or a new packet for a part they revised. It can carry suggestions. A suggestion with the same tag and name as one the person accepted updates it: give only the values that change.',
      inputSchema: {
        discussion: discussionRef.describe('The discussion’s number, such as 7, or its id.'),
        text: z
          .string()
          .describe(
            `The comment, in plain words. With suggestions, one question of at most ${PACKET.questionWords} words, or nothing, as in open_discussion.`,
          ),
        suggestions,
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ discussion, text, suggestions: list, reason: why, agent: name }) =>
      discuss(
        {
          kind: 'add-comment',
          discussion: String(discussion),
          input: { text, suggestions: withValues(list) },
        },
        why,
        name,
      ),
  );
};

const registerAddTool = (server: McpServer, room: Room) => {
  const discuss = discussIn(room);
  server.registerTool(
    'add_to_schema',
    {
      title: 'Add to schema',
      description:
        'Add tags, fields or prompts to the schema in use. Send only what is new: new tags with their fields, a tag the schema has with only its new fields, and new prompts. The planner writes the schema in use with them added, as a new schema that is in use at once.',
      inputSchema: {
        id: z.string().min(1).describe('A new id for the schema, such as v3.'),
        note: z.string().describe('What you add, and why.'),
        tags: z
          .array(tagAdditionShape)
          .optional()
          .describe(
            'New tags, each with a description and its fields. For a tag the schema has, its name and only its new fields.',
          ),
        prompts: z.array(promptShape).optional().describe('New prompts.'),
        parent: z
          .string()
          .optional()
          .describe(
            'The schema to add to. Default: the schema in use. Added to any other, the new schema waits for the person to choose it.',
          ),
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ id, note, tags, prompts, parent: base, reason: why, agent: name }) =>
      discuss(
        {
          kind: 'add-to-schema',
          parent: base,
          additions: { id, note, tags: tags ?? [], prompts: prompts ?? [] },
        },
        why,
        name,
      ),
  );
};

const registerSchemaTools = (server: McpServer, room: Room) => {
  const discuss = discussIn(room);
  server.registerTool(
    'define_schema',
    {
      title: 'Define schema',
      description:
        'Write a whole new schema: every tag with its fields, and every prompt. To add to the schema in use, call add_to_schema instead. A schema is never changed: write a new one with the current one as its parent. A new schema that leaves out something of its parent must list it in removes. A schema that changes or removes anything waits for the person to choose it.',
      inputSchema: {
        id: z.string().min(1).describe('A new id, such as v1.'),
        parent: z.string().nullable().describe('The id of the schema this one changes, or null.'),
        note: z.string().describe('What changed from the parent, and why.'),
        tags: z
          .array(tagShape)
          .describe(
            'Every tag of the new schema: the tags of the parent it keeps, as they are or changed, and any new ones.',
          ),
        prompts: z.array(promptShape).describe('Every prompt of the new schema.'),
        removes: removalsShape
          .optional()
          .describe(
            'What the new schema leaves out of its parent on purpose: tag names, fields as Tag.field, and prompt names.',
          ),
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ reason: why, agent: name, removes, ...schema }) =>
      discuss({ kind: 'define-schema', schema, removes }, why, name),
  );
  server.registerTool(
    'withdraw_schema',
    {
      title: 'Withdraw schema',
      description:
        'Take back a schema you defined that is waiting for the person to choose it, such as one written by mistake. A schema in use, or one a discussion reads with or another schema came from, can’t be withdrawn.',
      inputSchema: { schema: z.string().min(1).describe('The schema’s id.'), reason, agent },
      annotations: WRITE,
    },
    ({ schema, reason: why, agent: name }) =>
      discuss({ kind: 'withdraw-schema', schema }, why, name),
  );
};

const registerTreeTool = (server: McpServer, room: Room) => {
  const discuss = discussIn(room);
  server.registerTool(
    'propose_tree',
    {
      title: 'Propose tree',
      description: `Propose a tree of points in one call. Each point names its parent: a point under another point of the list sits under it, and a top point can sit under something the person has. The planner finds each point’s block from its first quote, cuts the tree into packets of at most ${PACKET.parts} points, parents first, and writes each packet as a comment. The person answers the packets in any order. A point with the name of something the person has is an update: give only what changes, such as its parent. Accepting a move leaves a reference in the old place. Returns each packet as the person will see it.`,
      inputSchema: {
        discussion: discussionRef
          .optional()
          .describe(
            'The discussion it goes in, by number, such as 7, or id. Default: a new discussion.',
          ),
        points: z
          .array(pointInput)
          .min(1)
          .describe('The points, each top point before the points under it.'),
        schema: z
          .string()
          .optional()
          .describe('For a new discussion, the schema id. Default: the schema in use.'),
        reason,
        agent,
      },
      annotations: WRITE,
    },
    ({ discussion, points, schema, reason: why, agent: name }) =>
      discuss(
        {
          kind: 'propose-tree',
          input: {
            discussion: discussion === undefined ? undefined : String(discussion),
            schema,
            points: withValues(points),
          },
        },
        why,
        name,
      ),
  );
};

export const registerDiscussionTools = (server: McpServer, room: Room): void => {
  registerReadTools(server, room);
  registerFindTools(server, room);
  registerWriteTools(server, room);
  registerAddTool(server, room);
  registerSchemaTools(server, room);
  registerTreeTool(server, room);
};
