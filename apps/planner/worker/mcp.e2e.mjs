// End-to-end test of the MCP server against `wrangler dev` (EPIC.md Milestone 5 and Phase 4): OAuth
// discovery, client registration, consent, token exchange, then MCP tool calls, checking that a device
// connected to the sync receives each edit as an `agent:` event, that a discussion an agent opens is
// decided by the person from a device, and that read_retrievals reads what a device recorded it showed
// and opened (Phase 5), while a retrieval by an agent is refused, and that a tree an agent proposes is
// cut into packets and read back as a tree once the person accepts a point, and that the sync door takes
// a device's messages as one request and shares what it writes with the device. Run by hand from the
// house's root, not part of planner:check:
//
//   pnpm exec tsx apps/planner/worker/mcp.e2e.mjs
//
// It starts `wrangler dev` on a spare port with fresh local state, Access off and DEV_TENANT set, and
// stops it at the end.

import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  authored,
  changedEvent,
  discussionCommentedEvent,
  discussionDecidedEvent,
  plannerOpenedEvent,
  retrievalSurfacedEvent,
  seededEvent,
} from '../src/log/events.ts';
import { assemble, toPieces } from '../src/sync/protocol.ts';

const PLANNER = path.join(import.meta.dirname, '..');
const REDIRECT_URI = 'http://127.0.0.1:9/callback';

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};

const startWorker = async () => {
  const port = 8900 + Math.floor(Math.random() * 100);
  const state = mkdtempSync(path.join(tmpdir(), 'planner-mcp-'));
  const args = [
    'exec',
    'wrangler',
    'dev',
    '--port',
    String(port),
    '--persist-to',
    state,
    // Keep the local origin in request.url; the OAuth metadata is built from it.
    '--infer-origin-from-routes=false',
    ...['DEV_TENANT:test@example.com', 'ACCESS_TEAM_DOMAIN:', 'ACCESS_AUD:'].flatMap((value) => [
      '--var',
      value,
    ]),
  ];
  const child = spawn('pnpm', args, {
    cwd: PLANNER,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  const output = [];
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));
  const stop = () => {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // already exited
    }
    rmSync(state, { recursive: true, force: true });
  };
  const deadline = Date.now() + 60_000;
  while (!output.join('').includes('Ready on')) {
    if (Date.now() > deadline || child.exitCode !== null) {
      stop();
      throw new Error(`wrangler dev did not start:\n${output.join('')}`);
    }
    await sleep(200);
  }
  return { url: `http://127.0.0.1:${String(port)}`, stop, output };
};

const waitFor = async (what, ok, ms = 20_000) => {
  const deadline = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(25);
  }
};

const SEED_DOCUMENT = {
  version: 1,
  week: {
    id: 'w1',
    start: '2026-12-07',
    days: {
      mon: [{ id: 'b-cello', type: 'todo', text: 'Call Mom about the cello', done: false }],
      tue: [{ id: 'b-walk', type: 'text', text: 'Walked by the water with Mom' }],
      wed: [],
      thu: [],
      fri: [],
      weekend: [],
      notes: [],
    },
  },
  archive: [],
  lists: [{ id: 'p1', name: 'Reading', kind: 'doc', items: [] }],
  folders: [],
  routines: [],
  settings: {},
};

/** Connects a sync client that seeds the planner and records every shared event and every refusal. */
const connectDevice = (base) =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/sync`);
    const state = { waiting: [], whole: [], refused: [] };
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (message.type === 'refused') state.refused = [...state.refused, message];
      if (message.type !== 'shared') return;
      const { whole, waiting } = assemble(state.waiting, message.pieces);
      state.waiting = waiting;
      state.whole = [...state.whole, ...whole];
    });
    socket.addEventListener('error', () => reject(new Error('device could not connect')));
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'hello', device: 'laptop', after: 0 }));
      const event = seededEvent(authored, '2026-12-08T09:00:00.000Z', SEED_DOCUMENT);
      socket.send(JSON.stringify({ type: 'append', pieces: toPieces('laptop', 1, event) }));
      const send = (seq, next) =>
        socket.send(JSON.stringify({ type: 'append', pieces: toPieces('laptop', seq, next) }));
      resolve({ state, send, close: () => socket.close() });
    });
  });

const cookieHeader = (response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

const postJson = async (url, body) =>
  (
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  ).json();

const postForm = (url, fields, headers = {}) =>
  fetch(url, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields),
  });

/** Runs the OAuth flow a client such as Claude follows, and returns an access token. */
const getAccessToken = async (base) => {
  const resource = await (await fetch(`${base}/.well-known/oauth-protected-resource/mcp`)).json();
  check(
    'protected resource metadata names the authorization server',
    resource.authorization_servers?.[0] === base,
  );
  const server = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
  check(
    'authorization server metadata has a registration endpoint',
    typeof server.registration_endpoint === 'string',
  );
  const client = await postJson(server.registration_endpoint, {
    client_name: 'An app',
    redirect_uris: [REDIRECT_URI],
    token_endpoint_auth_method: 'none',
  });
  const verifier = randomBytes(32).toString('base64url');
  const authorizeUrl = new URL(server.authorization_endpoint);
  Object.entries({
    response_type: 'code',
    client_id: client.client_id,
    redirect_uri: REDIRECT_URI,
    scope: 'planner',
    state: 'xyz',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    resource: resource.resource,
  }).forEach(([key, value]) => authorizeUrl.searchParams.set(key, value));
  const consent = await fetch(authorizeUrl);
  const html = await consent.text();
  check('consent page shows the client name', html.includes('Allow An app to read and edit'));
  const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1] ?? '';
  const approved = await postForm(
    authorizeUrl,
    { handle, decision: 'approve' },
    { Cookie: cookieHeader(consent) },
  );
  const redirect = new URL(approved.headers.get('Location') ?? 'http://none');
  check(
    'approving redirects with a code',
    redirect.searchParams.has('code'),
    String(approved.status),
  );
  const tokens = await (
    await postForm(server.token_endpoint, {
      grant_type: 'authorization_code',
      code: redirect.searchParams.get('code') ?? '',
      redirect_uri: REDIRECT_URI,
      client_id: client.client_id,
      code_verifier: verifier,
      resource: resource.resource,
    })
  ).json();
  check('code exchanges for an access token', typeof tokens.access_token === 'string');
  return tokens.access_token;
};

/** Sends one MCP JSON-RPC request and returns the parsed response. */
const mcpRequest = async (base, token, id, method, params = {}) => {
  const response = await fetch(`${base}/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  return response.json();
};

const resultText = (response) => response.result?.content?.[0]?.text ?? JSON.stringify(response);

const callTool = (base, token, id, name, args = {}) =>
  mcpRequest(base, token, id, 'tools/call', { name, arguments: args }).then(resultText);

const exerciseTools = async (base, token, device) => {
  const init = await mcpRequest(base, token, 1, 'initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'e2e', version: '1' },
  });
  check('initialize returns the server name', init.result?.serverInfo?.name === 'planner');
  check('instructions do not mention the user', !/danny/i.test(init.result?.instructions ?? ''));
  const list = await mcpRequest(base, token, 2, 'tools/list');
  const names = (list.result?.tools ?? []).map((tool) => tool.name);
  check('tools/list returns 26 tools', names.length === 26, names.join(', '));
  const goal = await callTool(base, token, 3, 'add_goal', {
    page: 'Health',
    name: 'Rest',
    reason: 'Test: add a goal.',
  });
  check('add_goal creates a goals page', goal.includes('new goals page Health'), goal);
  const added = await callTool(base, token, 4, 'add_blocks', {
    blocks: [
      { text: 'Nap after lunch', day: 'wed', goal: 'Rest' },
      { text: 'Gilead', type: 'bullet', page: 'Reading' },
    ],
    reason: 'Test: add two blocks.',
  });
  check('add_blocks adds both blocks', added.split('\n').length === 2, added);
  const overview = await callTool(base, token, 5, 'read_planner');
  check(
    'read_planner shows the block and its goal',
    overview.includes('Nap after lunch') && overview.includes('goal: Rest'),
  );
  await waitFor('the agent event on the device', () => device.state.whole.length >= 3);
  const last = device.state.whole.at(-1)?.event;
  check(
    'the device receives the edit as agent:claude with its reason',
    last?.actor === 'agent:claude' && last?.because === 'Test: add two blocks.',
  );
  const missing = await mcpRequest(base, token, 6, 'tools/call', {
    name: 'remove_block',
    arguments: { id: 'missing', reason: 'Test: unknown id.' },
  });
  check(
    'an unknown id returns a tool error',
    missing.result?.isError === true,
    resultText(missing),
  );
};

const exerciseDiscussions = async (base, token, device) => {
  const schema = await callTool(base, token, 10, 'read_schema');
  check('read_schema shows the starter schema', schema.startsWith('Schema in use: v0'), schema);
  const fresh = await callTool(base, token, 11, 'list_new_blocks');
  check(
    'list_new_blocks lists what the person wrote and not what an agent added',
    fresh.includes('b-cello') && !fresh.includes('Nap after lunch'),
    fresh,
  );
  const prompt = await callTool(base, token, 12, 'fill_prompt', {
    prompt: 'suggest',
    block: 'b-cello',
  });
  check('fill_prompt fills the block into the prompt', prompt.includes('Call Mom about the cello'));
  const unknownTag = await mcpRequest(base, token, 13, 'tools/call', {
    name: 'open_discussion',
    arguments: {
      blocks: ['b-cello'],
      text: 'Who is this?',
      suggestions: [{ block: 'b-cello', tag: 'missing', confidence: 0.5 }],
      reason: 'Test: an unknown tag.',
    },
  });
  check('an unknown tag returns a tool error', unknownTag.result?.isError === true);
  const mannered = await mcpRequest(base, token, 17, 'tools/call', {
    name: 'open_discussion',
    arguments: {
      blocks: ['b-cello'],
      text: 'A call — or a way home?',
      reason: 'Test: an em dash.',
    },
  });
  check(
    'a comment with an em dash returns a tool error asking for plain words',
    mannered.result?.isError === true && resultText(mannered).includes('Write it plainly'),
    resultText(mannered),
  );
  const wordy = await mcpRequest(base, token, 18, 'tools/call', {
    name: 'open_discussion',
    arguments: {
      blocks: ['b-cello'],
      text: 'This one is about your mom, so I would keep her as a person. Is that right?',
      suggestions: [{ block: 'b-cello', tag: 'person', values: { name: 'Mom' }, confidence: 0.9 }],
      reason: 'Test: a packet with a written reading.',
    },
  });
  check(
    'a packet whose text is more than one short question is refused',
    wordy.result?.isError === true &&
      resultText(wordy).includes('one question of at most 12 words'),
    resultText(wordy),
  );
  const count = device.state.whole.length;
  const opened = await callTool(base, token, 14, 'open_discussion', {
    blocks: ['b-cello'],
    text: 'Is the call about the summer concert?',
    suggestions: [
      {
        block: 'b-cello',
        tag: 'person',
        values: { name: 'Mom', relation: 'mother' },
        quotes: { name: 'mom' },
        confidence: 0.9,
      },
    ],
    reason: 'Test: open a discussion.',
    agent: 'e2e',
  });
  const ids = /Opened discussion 1 \(id (\S+)\) .* Suggestions: (\S+) /.exec(opened);
  check('open_discussion returns the new ids', ids !== null, opened);
  check(
    'open_discussion shows the packet as the person will see it',
    opened.includes('Call [Mom]¹ about the cello') &&
      opened.includes('¹ Person, 90%: Name: Mom · Relation: mother (inferred)'),
    opened,
  );
  await waitFor('the discussion on the device', () => device.state.whole.length > count);
  const event = device.state.whole.at(-1)?.event;
  check(
    'the device receives the discussion as agent:e2e with its reason',
    event?.kind === 'discussion.opened' &&
      event.actor === 'agent:e2e' &&
      event.because === 'Test: open a discussion.',
  );
  const after = await callTool(base, token, 15, 'list_new_blocks');
  check('a discussed block is no longer new', !after.includes('b-cello'), after);
  const decided = discussionDecidedEvent(
    authored,
    new Date().toISOString(),
    ids?.[1] ?? '',
    ids?.[2] ?? '',
    'accepted',
  );
  device.send(2, decided);
  await waitFor('the decision on the device', () => device.state.whole.length > count + 1);
  const discussions = await callTool(base, token, 16, 'read_discussions');
  check(
    'read_discussions shows the person accepted the suggestion',
    discussions.includes('the person decided') && discussions.includes('¹ Person, 90%: Name: Mom'),
    discussions,
  );
  check('the suggestion reads as accepted', / accepted on /.test(discussions), discussions);
  check(
    'read_discussions draws the packet with its question',
    discussions.includes('packet 1.1: Is the call about the summer concert?') &&
      discussions.includes('[Mom]¹'),
    discussions,
  );
  const followed = await callTool(base, token, 17, 'add_comment', {
    discussion: '1',
    text: '',
    suggestions: [
      {
        block: 'b-walk',
        tag: 'person',
        values: { name: 'Mom', relation: 'mother, who walks' },
        quotes: { name: 'Mom' },
        confidence: 0.7,
      },
    ],
    reason: 'Test: a follow-up by number that brings in a block and updates what was accepted.',
    agent: 'e2e',
  });
  check(
    'add_comment takes a discussion number, brings in a block and draws an update',
    followed.includes('to discussion 1.') &&
      followed.includes('It brings b-walk into the discussion.') &&
      followed.includes('updates what you have ✓'),
    followed,
  );
  const related = await callTool(base, token, 22, 'find_related', { text: 'Mom needs rest' });
  check(
    'find_related lists the block, the accepted suggestion and the goal that share words',
    related.includes('block b-cello') &&
      related.includes('accepted suggestion') &&
      /goal \S+, Health: "Rest"/.test(related),
    related,
  );
};

/** Proposes a tree of seven points under the accepted Mom, accepts its top point from the device,
 *  and reads the tree back. */
const exerciseTrees = async (base, token, device) => {
  const steps = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'];
  const proposed = await callTool(base, token, 30, 'propose_tree', {
    points: [
      {
        values: { text: 'Walks by the water' },
        quotes: { text: 'Walked by the water' },
        parent: 'Mom',
        confidence: 0.8,
      },
      ...steps.map((text) => ({ values: { text }, parent: 'Walks by the water', confidence: 0.6 })),
    ],
    reason: 'Test: a tree cut into packets.',
    agent: 'e2e',
  });
  check(
    'propose_tree cuts seven points into packets of five and two, under a point the person has',
    /^Opened discussion 2 \(id \S+\) with a tree of 7 points in 2 packets\./.test(proposed) &&
      proposed.includes('¹ Point, 80%, under Mom ✓: Walks by the water') &&
      proposed.includes('Packet 2.2:'),
    proposed,
  );
  const none = await callTool(base, token, 31, 'read_trees');
  check('read_trees has no tree before the person accepts', none.startsWith('No trees yet.'), none);
  const opened = device.state.whole.findLast(({ event }) => event.kind === 'discussion.opened');
  const discussion = opened?.event.payload.discussion ?? '';
  const top = opened?.event.payload.comment.suggestions[0]?.id ?? '';
  const count = device.state.whole.length;
  device.send(
    8,
    discussionDecidedEvent(authored, new Date().toISOString(), discussion, top, 'accepted'),
  );
  await waitFor('the acceptance on the device', () => device.state.whole.length > count);
  const trees = await callTool(base, token, 32, 'read_trees');
  check(
    'read_trees shows the accepted point under Mom, on a page named for her',
    trees.startsWith('## Mom #person') && trees.includes('\n- Walks by the water'),
    trees,
  );
  const under = await callTool(base, token, 35, 'query_points', { under: 'Mom' });
  check(
    'query_points lists the point under Mom, with what it sits under',
    under.startsWith('1 point match') &&
      under.includes('- Walks by the water (id ') &&
      under.includes('  Under: Mom'),
    under,
  );
  const moved = await callTool(base, token, 33, 'propose_tree', {
    discussion: 2,
    points: [{ values: { text: 'Walks by the water' }, parent: null, confidence: 0.7 }],
    reason: 'Test: a branch moved to the top.',
    agent: 'e2e',
  });
  check(
    'propose_tree takes a discussion by number, and parent null moves a point the person has to the top',
    moved.startsWith('Added to discussion 2 with a tree of 1 point in 1 packet.') &&
      moved.includes('Point, 70%, to the top, updates what you have ✓: Walks by the water'),
    moved,
  );
  const comment = device.state.whole.findLast(({ event }) => event.kind === 'discussion.commented');
  const move = comment?.event.payload.comment.suggestions[0]?.id ?? '';
  const before = device.state.whole.length;
  device.send(
    9,
    discussionDecidedEvent(authored, new Date().toISOString(), discussion, move, 'accepted'),
  );
  await waitFor('the move on the device', () => device.state.whole.length > before);
  const after = await callTool(base, token, 34, 'read_trees');
  check(
    'read_trees leaves a reference under Mom once the person accepts the move',
    after.startsWith('## Mom #person') &&
      after.includes('\n- ↗ Walks by the water (lives at the top)'),
    after,
  );
};

const DAY_AFTER_SEED = (minutes) => new Date(Date.UTC(2026, 11, 9, 9, minutes)).toISOString();

/** Records, as the person's device, a search and the block opened from it, then the review panel
 *  showing the agent's discussion and the person's reply in it. */
const recordShowingAndUse = (device, discussion) => {
  const cello = { kind: 'block', id: 'b-cello' };
  device.send(
    3,
    retrievalSurfacedEvent(authored, DAY_AFTER_SEED(0), {
      id: 'e2e-search',
      shownIn: 'search',
      query: 'cello',
      candidates: [cello],
    }),
  );
  device.send(
    4,
    plannerOpenedEvent(authored, DAY_AFTER_SEED(0), { target: cello, retrieval: 'e2e-search' }),
  );
  device.send(
    5,
    retrievalSurfacedEvent(authored, DAY_AFTER_SEED(5), {
      id: 'e2e-review',
      shownIn: 'review',
      candidates: [discussion],
    }),
  );
  device.send(
    6,
    discussionCommentedEvent(authored, DAY_AFTER_SEED(10), discussion, {
      id: 'e2e-reply',
      text: 'Yes, the summer one.',
      suggestions: [],
    }),
  );
};

const exerciseRetrievals = async (base, token, device) => {
  const empty = await callTool(base, token, 20, 'read_retrievals');
  check(
    'read_retrievals says when nothing is recorded',
    empty.startsWith('Search: nothing recorded yet.'),
    empty,
  );
  const discussion = device.state.whole.find(({ event }) => event.kind === 'discussion.opened')
    ?.event.payload.discussion;
  const count = device.state.whole.length;
  recordShowingAndUse(device, discussion ?? '');
  await waitFor('the four records on the device', () => device.state.whole.length >= count + 4);
  const measures = await callTool(base, token, 21, 'read_retrievals');
  check(
    'read_retrievals reads the search as used, at rank 1',
    measures.includes('1 search; the person opened a result from 1 (100%)') &&
      measures.includes('Mean reciprocal rank: 1.00'),
    measures,
  );
  check(
    'R(t) counts the block, first written a day before the search',
    measures.includes('R(t): 1 search opened'),
    measures,
  );
  check(
    'read_retrievals reads the discussion as answered, five minutes after the panel opened',
    measures.includes('showing 1 discussion. The person answered 1 (100%)') &&
      measures.includes('to an answer: 5 minutes'),
    measures,
  );
  check(
    'read_retrievals reads the first packet as taken whole, at 90% confidence, and the follow-up as waiting',
    measures.includes('2 packets: 1 taken whole, 0 taken in part, 0 declined whole, 1 waiting') &&
      measures.includes('90% to 100%: 1, 0, 0, 0, 0; 100% accepted'),
    measures,
  );
  device.send(
    7,
    retrievalSurfacedEvent(
      { actor: 'agent:claude', because: 'Test: an agent retrieval.' },
      DAY_AFTER_SEED(20),
      {
        id: 'e2e-agent',
        shownIn: 'search',
        query: 'cello',
        candidates: [],
      },
    ),
  );
  await waitFor('the refusal on the device', () => device.state.refused.length > 0);
  const reason = device.state.refused.at(-1)?.reason ?? '';
  check('a retrieval by an agent is refused (INV-PLN-015)', reason.includes('INV-PLN-015'), reason);
};

const postSync = (base, body, headers = {}) =>
  fetch(`${base}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

const sharedIn = (replies) =>
  assemble(
    [],
    replies.flatMap((reply) => (reply.type === 'shared' ? reply.pieces : [])),
  ).whole;

/** Reads and writes through the sync door, as the relay does (EPIC.md Phase 4). */
const exerciseDoor = async (base, device) => {
  const read = await (await postSync(base, [{ type: 'hello', device: 'relay', after: 0 }])).json();
  const head = device.state.whole.at(-1)?.seq;
  check(
    'the sync door answers hello with the whole shared log',
    read[0]?.type === 'welcome' && read[0].head === head && sharedIn(read).length === head,
    `${String(sharedIn(read).length)} events, head ${String(read[0]?.head)}`,
  );
  const event = changedEvent(authored, '2026-12-10T09:00:00.000Z', [
    { op: 'set', path: ['week', 'intention'], value: 'Written through the door' },
  ]);
  const messages = [
    { type: 'hello', device: 'relay', after: head },
    { type: 'append', pieces: toPieces('relay', 1, event) },
  ];
  const written = sharedIn(await (await postSync(base, messages)).json());
  check(
    'the sync door shares what it writes',
    written.length === 1 && written[0].origin === 'relay' && written[0].seq === head + 1,
  );
  await waitFor('the written event on the device', () =>
    device.state.whole.some((one) => one.origin === 'relay'),
  );
  check('a device with a socket open receives what the door wrote', true);
  const again = sharedIn(await (await postSync(base, messages)).json());
  check(
    'the same event sent again keeps its place',
    again.at(-1)?.seq === head + 1 &&
      device.state.whole.filter((one) => one.origin === 'relay').length === 1,
  );
  const elsewhere = await postSync(base, messages, { Origin: 'https://elsewhere.example' });
  const malformed = await postSync(base, 'not a list');
  const put = await fetch(`${base}/sync`, { method: 'PUT' });
  check(
    'the sync door refuses another site, a body that is not a list, and other methods',
    elsewhere.status === 403 && malformed.status === 400 && put.status === 405,
    `${String(elsewhere.status)} ${String(malformed.status)} ${String(put.status)}`,
  );
};

const main = async () => {
  const worker = await startWorker();
  try {
    const anonymous = await fetch(`${worker.url}/mcp`, { method: 'POST' });
    check(
      '/mcp without a token returns 401 with resource metadata',
      anonymous.status === 401 &&
        (anonymous.headers.get('WWW-Authenticate') ?? '').includes('oauth-protected-resource'),
    );
    const device = await connectDevice(worker.url);
    await waitFor('the seed event', () => device.state.whole.length === 1);
    const token = await getAccessToken(worker.url);
    await exerciseTools(worker.url, token, device);
    await exerciseDiscussions(worker.url, token, device);
    await exerciseRetrievals(worker.url, token, device);
    await exerciseTrees(worker.url, token, device);
    await exerciseDoor(worker.url, device);
    device.close();
  } catch (error) {
    check('run completed', false, error instanceof Error ? error.message : String(error));
    console.log(worker.output.join('').slice(-3000));
  } finally {
    worker.stop();
  }
  const failed = checks.filter((one) => !one.ok).length;
  console.log(`${String(checks.length - failed)} of ${String(checks.length)} checks passed`);
  process.exitCode = failed === 0 ? 0 : 1;
};

await main();
