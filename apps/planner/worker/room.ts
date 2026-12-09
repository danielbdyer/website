// One person's room (EPIC.md Phase 2): the Durable Object that holds their log and orders the appends of
// every device they write from. Its sockets hibernate, so a room with no one typing costs nothing and
// wakes when a message arrives. The room is a thin shell: what it answers is decided in log.ts, and what
// it keeps lives in sqlite.ts. The MCP server (mcp.ts) also reads and edits the planner through the room;
// each agent edit is appended to the log as one event and sent to every connected device. Written here, so it meets the house's bar from birth.

import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { applyEdit, type Edit } from '../src/agent/edits';
import { renderView, type View } from '../src/agent/read';
import { exportOf } from '../src/fabric/export';
import { changedEvent } from '../src/log/events';
import { diff } from '../src/log/ops';
import { EMPTY, project, type Projection } from '../src/log/project';
import { toPieces } from '../src/sync/protocol';
import { answer, append, readClientMessage, sharedEvents, type Reply, type Store } from './log';
import { sqliteStore } from './sqlite';

const send = (socket: WebSocket, message: Reply['message']) => {
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // A socket already closing hears nothing more; it says hello again when it comes back.
  }
};

/** Each reply sent where it goes: to the device that spoke, or to every device of the person. */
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

/** A message from one device, answered. A device remembers it said hello, across hibernation. */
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
  // One still connecting hears what is shared in its replay, never an event ahead of the ones it hasn't heard.
  deliver(answer(store, message, greeted !== null), socket, greetedSockets(state));
};

/** The actor recorded on MCP edits, and the origin their events are appended under. */
export const AGENT_ACTOR = 'agent:claude';
const AGENT_ORIGIN = 'mcp';

/** Appends an agent edit to the log as one event and sends it to every connected device. Throws if the log refuses it. */
const appendAgentEdit = (
  store: Store,
  state: DurableObjectState,
  ops: Parameters<typeof changedEvent>[2],
  because: string,
) => {
  const event = changedEvent({ actor: AGENT_ACTOR, because }, new Date().toISOString(), ops);
  const replies = append(store, toPieces(AGENT_ORIGIN, store.head() + 1, event));
  const refused = replies.find((reply) => reply.message.type === 'refused');
  if (refused?.message.type === 'refused') throw new Error(refused.message.reason);
  const sockets = greetedSockets(state);
  replies.forEach(({ message }) => {
    sockets.forEach((socket) => {
      send(socket, message);
    });
  });
};

/** A device connecting: its socket handed to the runtime, which holds it while the room sleeps. */
const connect = (state: DurableObjectState, request: Request): Response => {
  if (request.headers.get('Upgrade') !== 'websocket')
    return new Response('the sync speaks WebSocket', { status: 426 });
  const { 0: device, 1: room } = new WebSocketPair();
  state.acceptWebSocket(room);
  return new Response(null, { status: 101, webSocket: device });
};

/** A device closing, answered in kind; a code no one may send (1005, 1006, 1015) is answered with 1000. */
const closeSocket = (socket: WebSocket, code: number) => {
  try {
    socket.close([1005, 1006, 1015].includes(code) ? 1000 : code, 'goodbye');
  } catch {
    // The runtime may have answered the close already.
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

  override fetch(request: Request): Response {
    return new URL(request.url).pathname === '/export'
      ? Response.json(exportOf(sharedEvents(this.store), new Date().toISOString()), {
          headers: { 'Cache-Control': 'no-store' },
        })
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
    if (ops.length > 0) appendAgentEdit(this.store, this.ctx, ops, reason);
    return result.summary;
  }

  private currentDocument(): Readonly<Record<string, unknown>> {
    this.projection = project(sharedEvents(this.store, this.projection.step), this.projection);
    const { document } = this.projection;
    if (document === undefined)
      throw new Error('The planner has not been opened on any device yet.');
    return document;
  }

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    handleMessage(this.store, this.ctx, socket, data);
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    closeSocket(socket, code);
  }
}
