// One person's room (EPIC.md Phase 2): the Durable Object that holds their log and orders the appends of
// every device they write from. Its sockets hibernate, so a room with no one typing costs nothing and
// wakes when a message arrives. The room is a thin shell: what it answers is decided in log.ts, and what
// it keeps lives in sqlite.ts. Written here, so it meets the house's bar from birth.

import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { exportOf } from '../src/fabric/export';
import { answer, readClientMessage, sharedEvents, type Reply, type Store } from './log';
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

/** A message from one device, answered. A device remembers it said hello, across hibernation. */
const hear = (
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
  // Only devices that have said hello hear what is shared: one still connecting hears it in its replay,
  // in order, and never an event ahead of the ones it hasn't heard yet.
  const greetedSockets = state
    .getWebSockets()
    .filter((other) => other.deserializeAttachment() !== null);
  deliver(answer(store, message, greeted !== null), socket, greetedSockets);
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
const closeBack = (socket: WebSocket, code: number) => {
  try {
    socket.close([1005, 1006, 1015].includes(code) ? 1000 : code, 'goodbye');
  } catch {
    // The runtime may have answered the close already.
  }
};

// eslint-disable-next-line no-restricted-syntax -- a Durable Object is a class the runtime constructs
export class PlannerRoom extends DurableObject<Env> {
  private readonly store: Store;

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

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    hear(this.store, this.ctx, socket, data);
  }

  override webSocketClose(socket: WebSocket, code: number): void {
    closeBack(socket, code);
  }
}
