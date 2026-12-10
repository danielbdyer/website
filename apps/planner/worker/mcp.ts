// MCP server for the planner (EPIC.md Milestone 5, DECISIONS.md D-010). Claude clients (chat, projects,
// Claude Code) connect here to read and edit the planner. Reads and edits go to the tenant's PlannerRoom,
// which appends each edit to the log as an event by `agent:claude` with the agent's reason. Requests
// reach this handler only with an access token from the planner's OAuth server (index.ts); the token's
// props hold the tenant. The transport is stateless.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/cfworker';
import { z } from 'zod';
import { DAY_KEYS } from '../src/agent/blocks';
import { BLOCK_TYPES, PAGE_KINDS, type Edit } from '../src/agent/edits';
import { renderInstructions } from '../src/agent/model';
import type { View } from '../src/agent/read';
import { registerDiscussionTools } from './discussions';
import type { Env } from './env';
import type { PlannerRoom } from './room';

/** The props stored with an access token. */
export interface TokenProps {
  readonly tenant: string;
}

type Room = DurableObjectStub<PlannerRoom>;

const reason = z.string().min(1).describe('Why this change is being made, in one sentence.');
const goalRef = z
  .string()
  .describe('Goal id or name. Use "name · page" when the name is on more than one page.');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-mm-dd.');

const targetFields = {
  day: z
    .enum(DAY_KEYS)
    .optional()
    .describe('A day of the current week. notes holds blocks with no day.'),
  page: z.string().optional().describe('Page name or id.'),
  entry: isoDate.optional().describe('With page: journal entry date; created if missing.'),
  column: z.string().optional().describe('With page: board column name or id.'),
  date: isoDate.optional().describe('With page: scheduled date.'),
  parent: z.string().optional().describe('Id of the block to nest under.'),
  after: z.string().optional().describe('Insert after this block id. Default: at the end.'),
  first: z.boolean().optional().describe('Insert at the start.'),
};

const newBlockSchema = z.object({
  text: z.string().describe('Plain text.'),
  type: z.enum(BLOCK_TYPES).optional().describe('Default: todo.'),
  done: z.boolean().optional(),
  goal: goalRef.optional().describe('Goal to link. With no target, the block goes under the goal.'),
  minutes: z.number().int().positive().optional().describe('Time estimate.'),
  ...targetFields,
});

const toolResult = (text: string, isError = false) => ({
  content: [{ type: 'text' as const, text }],
  ...(isError ? { isError } : {}),
});

/** Runs a PlannerRoom call and returns its text, or the error message as a tool error. */
const runRoomCall = async (call: () => Promise<string>) => {
  try {
    return toolResult(await call());
  } catch (error) {
    return toolResult(error instanceof Error ? error.message : String(error), true);
  }
};

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

const registerReadTools = (server: McpServer, room: Room) => {
  const read = (view: View) => runRoomCall(() => room.read(view));
  server.registerTool(
    'read_planner',
    {
      title: 'Read planner',
      description:
        'Current week by day with its intention, all goals pages in full, a list of other pages, and archived week dates.',
      annotations: READ_ONLY,
    },
    () => read({ kind: 'overview' }),
  );
  server.registerTool(
    'read_page',
    {
      title: 'Read page',
      description: 'One page in full: blocks, journal entries, board columns and scheduled dates.',
      inputSchema: { page: z.string().describe('Page name or id.') },
      annotations: READ_ONLY,
    },
    ({ page }) => read({ kind: 'page', page }),
  );
  server.registerTool(
    'read_week',
    {
      title: 'Read week',
      description: 'An archived week by its Monday date. Without a date, the current week.',
      inputSchema: { start: isoDate.optional() },
      annotations: READ_ONLY,
    },
    ({ start }) => read({ kind: 'week', start }),
  );
  server.registerTool(
    'search',
    {
      title: 'Search',
      description: 'Blocks anywhere whose text contains the query, with their location.',
      inputSchema: { query: z.string().min(1) },
      annotations: READ_ONLY,
    },
    ({ query }) => read({ kind: 'search', query }),
  );
  server.registerTool(
    'read_retrievals',
    {
      title: 'Read retrievals',
      description:
        'How the person used what the planner showed them. For search: how often they opened a result, at what rank, R(t) by week, and recent searches they opened nothing from. For the review panel: how many of the discussions shown they answered. For packets: by the agent’s confidence, and by quoted or inferred values, how many suggestions they accepted, declined or put off. Only the person’s devices record decisions and retrievals.',
      annotations: READ_ONLY,
    },
    () => runRoomCall(() => room.readRetrievals()),
  );
};

const registerBlockTools = (server: McpServer, room: Room) => {
  const edit = (change: Edit, why: string) => runRoomCall(() => room.edit(change, why));
  server.registerTool(
    'add_blocks',
    {
      title: 'Add blocks',
      description:
        'Add blocks, each to its own target: a day, a page, a journal entry, a board column, a scheduled date, a parent block, or a goal. Returns the new ids.',
      inputSchema: { blocks: z.array(newBlockSchema).min(1), reason },
      annotations: WRITE,
    },
    ({ blocks, reason: why }) => edit({ kind: 'add-blocks', blocks }, why),
  );
  server.registerTool(
    'update_block',
    {
      title: 'Update block',
      description:
        'Change a block’s text, done state, type, goal (null to unlink) or estimate (null to clear).',
      inputSchema: {
        id: z.string(),
        text: z.string().optional(),
        done: z.boolean().optional(),
        type: z.enum(BLOCK_TYPES).optional(),
        goal: goalRef.nullable().optional(),
        minutes: z.number().int().positive().nullable().optional(),
        reason,
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ reason: why, ...update }) => edit({ kind: 'update-block', ...update }, why),
  );
  server.registerTool(
    'move_block',
    {
      title: 'Move block',
      description:
        'Move a block and its children to another target or position. The id and goal link are kept.',
      inputSchema: { id: z.string(), ...targetFields, reason },
      annotations: WRITE,
    },
    ({ reason: why, ...move }) => edit({ kind: 'move-block', ...move }, why),
  );
  server.registerTool(
    'remove_block',
    {
      title: 'Remove block',
      description: 'Remove a block and its children. For finished todos, prefer marking them done.',
      inputSchema: { id: z.string(), reason },
      annotations: { ...WRITE, destructiveHint: true },
    },
    ({ id, reason: why }) => edit({ kind: 'remove-block', id }, why),
  );
};

const registerPageTools = (server: McpServer, room: Room) => {
  const edit = (change: Edit, why: string) => runRoomCall(() => room.edit(change, why));
  server.registerTool(
    'add_goal',
    {
      title: 'Add goal',
      description:
        'Add a goal to a page, creating the page as a goals page if it does not exist. An existing goal of that name is kept.',
      inputSchema: { page: z.string().min(1), name: z.string().min(1), reason },
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ page, name, reason: why }) => edit({ kind: 'add-goal', page, name }, why),
  );
  server.registerTool(
    'add_page',
    {
      title: 'Add page',
      description: 'Create a page. A board page can be given column names.',
      inputSchema: {
        name: z.string().min(1),
        kind: z.enum(PAGE_KINDS).optional().describe('Default: doc.'),
        goals: z.boolean().optional().describe('Mark the page as a goals page.'),
        columns: z.array(z.string().min(1)).optional(),
        reason,
      },
      annotations: WRITE,
    },
    ({ kind, reason: why, ...page }) => edit({ kind: 'add-page', ...page, pageKind: kind }, why),
  );
  server.registerTool(
    'rename_page',
    {
      title: 'Rename page',
      description: 'Rename a page.',
      inputSchema: { page: z.string(), name: z.string().min(1), reason },
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ page, name, reason: why }) => edit({ kind: 'rename-page', page, name }, why),
  );
  server.registerTool(
    'set_intention',
    {
      title: 'Set week intention',
      description: 'Set the current week’s intention. Empty text clears it.',
      inputSchema: { text: z.string(), reason },
      annotations: { ...WRITE, idempotentHint: true },
    },
    ({ text, reason: why }) => edit({ kind: 'set-intention', text }, why),
  );
};

const createServer = (room: Room): McpServer => {
  const server = new McpServer(
    { name: 'planner', title: 'Planner', version: '1.0.0' },
    // Workers cannot compile code at runtime, so schemas are validated with @cfworker/json-schema.
    { instructions: renderInstructions(), jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  );
  registerReadTools(server, room);
  registerBlockTools(server, room);
  registerPageTools(server, room);
  registerDiscussionTools(server, room);
  return server;
};

const isTokenProps = (props: unknown): props is TokenProps =>
  typeof props === 'object' &&
  props !== null &&
  typeof (props as { tenant?: unknown }).tenant === 'string';

export const mcpHandler = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { props } = ctx as ExecutionContext & { readonly props?: unknown };
    if (!isTokenProps(props)) return new Response('Token has no tenant', { status: 403 });
    // No session id generator: the transport is stateless.
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await createServer(env.ROOM.get(env.ROOM.idFromName(props.tenant))).connect(transport);
    return transport.handleRequest(request);
  },
};
