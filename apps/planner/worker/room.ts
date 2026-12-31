// The Durable Object that holds one person's shared log and orders appends from all of their devices
// (EPIC.md Phase 2). Its WebSockets use hibernation, so an idle PlannerRoom costs nothing. A device that
// can't hold a socket open sends its messages through the sync door instead (EPIC.md Phase 4). The replies
// are computed in log.ts and the storage is in sqlite.ts. The MCP server (mcp.ts) also reads and edits
// the planner through the PlannerRoom; each agent edit is appended to the log as one event and sent to
// every connected device. Discussions (src/discussion) take the same path: an agent's discussion or
// comment is checked against the projection, appended as one event, and sent to every device. What
// the person's devices showed and opened (src/retrieval) is read from the log by read_retrievals.

import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { applyEdit, type Edit } from '../src/agent/edits';
import { renderView, type View } from '../src/agent/read';
import {
  applyDiscussionChange,
  renderDiscussionView,
  type DiscussionChange,
  type DiscussionView,
} from '../src/discussion/changes';
import { exportOf } from '../src/fabric/export';
import { provenanceOf } from '../src/fabric/provenance';
import { changedEvent, type Attribution, type NewEvent } from '../src/log/events';
import { diff } from '../src/log/ops';
import { EMPTY, type Projection } from '../src/log/project';
import { calibrationOf, renderCalibration } from '../src/discussion/calibration';
import { measuresOf } from '../src/retrieval/measure';
import { renderMeasures } from '../src/retrieval/read';
import { toPieces } from '../src/sync/protocol';
import {
  answer,
  answerEach,
  append,
  readClientMessage,
  readClientMessages,
  sharedEvents,
  type Reply,
  type Store,
} from './log';
import { isSnapshotDue, keepSnapshot, projectShared } from './snapshots';
import { sqliteStore } from './sqlite';

const send = (socket: WebSocket, message: Reply['message']) => {
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // The socket is already closing. The device sends hello again when it reconnects.
  }
};

/** Sends each reply to the sender, or to every device of the person. */
const deliver = (replies: readonly Reply[], sender: WebSocket, everyone: readonly WebSocket[]) => {
  replies.forEach(({ to, message }) => {
    (to === 'sender' ? [sender] : everyone).forEach((socket) => {
      send(socket, message);
    });
  });
};

/** Returns the sockets that have sent hello. Only these receive shared events. */
const greetedSockets = (state: DurableObjectState): readonly WebSocket[] =>
  state.getWebSockets().filter((socket) => socket.deserializeAttachment() !== null);

/** Handles a message from one device. The socket's attachment records that it sent hello, and
 *  survives hibernation. */
const handleMessage = (
  store: Store,
  state: DurableObjectState,
  socket: WebSocket,
  data: string | ArrayBuffer,
) => {
  const message = readClientMessage(data);
  if (message === undefined) {
    socket.close(1007, 'not a planner message');
    return;
  }
  if (message.type === 'hello') socket.serializeAttachment({ device: message.device });
  const greeted: unknown = socket.deserializeAttachment();
  // Sockets that have not sent hello get no broadcasts. The replay after hello sends them events in order.
  deliver(answer(store, message, greeted !== null), socket, greetedSockets(state));
};

/** Sends a message to every device of the person that has sent hello. */
const sendToEveryone = (state: DurableObjectState, message: Reply['message']) => {
  greetedSockets(state).forEach((socket) => {
    send(socket, message);
  });
};

/** Answers a request to the sync door. Its replies come back as a list. What it shares also goes to
 *  every connected device. */
const handleRequest = (store: Store, state: DurableObjectState, body: string): Response => {
  const messages = readClientMessages(body);
  if (messages === undefined)
    return new Response('Send a JSON list of planner messages', { status: 400 });
  const replies = answerEach(store, messages);
  replies.forEach(({ to, message }) => {
    if (to === 'everyone') sendToEveryone(state, message);
  });
  return Response.json(
    replies.map(({ message }) => message),
    { headers: { 'Cache-Control': 'no-store' } },
  );
};

/** The actor recorded on MCP edits, and the origin their events are appended under. */
export const AGENT_ACTOR = 'agent:claude';
const AGENT_ORIGIN = 'mcp';

/** The attribution of an agent's event: `agent:claude`, or `agent:<name>` for an agent that names
 *  itself, so several agents in one discussion can be told apart. */
const agentAttribution = (because: string, name?: string): Attribution => ({
  actor: name === undefined ? AGENT_ACTOR : `agent:${name}`,
  because,
});

/** Appends an agent's event to the log and sends it to every connected device. Throws if the event is
 *  refused. */
const appendAgentEvent = (store: Store, state: DurableObjectState, event: NewEvent) => {
  const replies = append(store, toPieces(AGENT_ORIGIN, store.head() + 1, event));
  const refused = replies.find((reply) => reply.message.type === 'refused');
  if (refused?.message.type === 'refused') throw new Error(refused.message.reason);
  replies.forEach(({ message }) => {
    sendToEveryone(state, message);
  });
};

/** Accepts a device's WebSocket. The runtime holds the socket while the Durable Object hibernates. */
const connect = (state: DurableObjectState, request: Request): Response => {
  if (request.headers.get('Upgrade') !== 'websocket')
    return new Response('Expected a WebSocket upgrade request', { status: 426 });
  const { 0: device, 1: room } = new WebSocketPair();
  state.acceptWebSocket(room);
  return new Response(null, { status: 101, webSocket: device });
};

/** Closes the socket with the code the device sent. Reserved codes (1005, 1006, 1015) become 1000. */
const closeSocket = (socket: WebSocket, code: number) => {
  try {
    socket.close([1005, 1006, 1015].includes(code) ? 1000 : code, 'goodbye');
  } catch {
    // The runtime may have closed the socket already.
  }
};

// eslint-disable-next-line no-restricted-syntax -- a Durable Object is a class the runtime constructs
export class PlannerRoom extends DurableObject<Env> {
  private readonly store: Store;
  /** Cached projection of the log, advanced on each read. */
  private projection: Projection = EMPTY;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    this.store = sqliteStore(state.storage.sql);
  }

  override async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/export')
      return Response.json(exportOf(sharedEvents(this.store), new Date().toISOString()), {
        headers: { 'Cache-Control': 'no-store' },
      });
    this.keepSnapshotIfDue();
    return request.method === 'POST'
      ? handleRequest(this.store, this.ctx, await request.text())
      : connect(this.ctx, request);
  }

  /** Renders a view of the planner for the MCP server (src/agent/read.ts). */
  read(view: View): string {
    return renderView(this.currentDocument(), view);
  }

  /** Applies an MCP edit, appends it to the log, and returns its summary. */
  edit(edit: Edit, reason: string): string {
    const before = this.currentDocument();
    const result = applyEdit(before, edit, () => crypto.randomUUID());
    const ops = diff(before, result.document);
    const now = new Date().toISOString();
    if (ops.length > 0)
      appendAgentEvent(this.store, this.ctx, changedEvent(agentAttribution(reason), now, ops));
    return result.summary;
  }

  /** Renders a view of the schemas and discussions for the MCP server (src/discussion/changes.ts). */
  readDiscussions(view: DiscussionView): string {
    const document = this.currentDocument();
    const provenance = () => provenanceOf(sharedEvents(this.store));
    const now = new Date().toISOString();
    return renderDiscussionView(document, this.projection.discussions, provenance, view, now);
  }

  /** Renders how what the person's devices showed was used, read from the whole log
   *  (src/retrieval/measure.ts). */
  readRetrievals(): string {
    const events = sharedEvents(this.store);
    const calibration = calibrationOf(this.currentProjection().discussions);
    return [
      renderMeasures(measuresOf(events, provenanceOf(events))),
      '',
      renderCalibration(calibration),
    ].join('\n');
  }

  /** Checks an agent's discussion change, appends its events to the log, and returns its summary. */
  discuss(change: DiscussionChange, reason: string, agent?: string): string {
    const document = this.currentDocument();
    const now = new Date().toISOString();
    const newId = () => crypto.randomUUID();
    const who = agentAttribution(reason, agent);
    const result = applyDiscussionChange(
      document,
      this.projection.discussions,
      change,
      who,
      now,
      newId,
    );
    result.events.forEach((event) => {
      appendAgentEvent(this.store, this.ctx, event);
    });
    return result.summary;
  }

  /** Advances the cached projection to the end of the shared log and returns it. */
  private currentProjection(): Projection {
    this.projection = projectShared(this.store, this.projection);
    return this.projection;
  }

  /** Keeps a new snapshot if one is due. A failure is logged and tried again with the next message, so
   *  it never stops the sync. */
  private keepSnapshotIfDue(): void {
    try {
      if (isSnapshotDue(this.store)) keepSnapshot(this.store, this.currentProjection());
    } catch (error) {
      console.error('The snapshot could not be kept.', error);
    }
  }

  /** Advances the cached projection to the end of the shared log and returns its document. */
  private currentDocument(): Readonly<Record<string, unknown>> {
    const { document } = this.currentProjection();
    if (document === undefined)
      throw new Error('The planner has not been opened on any device yet.');
    return document;
  }

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    this.keepSnapshotIfDue();
    handleMessage(this.store, this.ctx, socket, data);
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    closeSocket(socket, code);
  }
}
