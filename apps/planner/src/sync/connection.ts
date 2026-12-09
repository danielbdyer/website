// The line to the planner's server: one WebSocket, opened again after it drops, sooner when the
// browser says it's back online, never faster than a growing pause while the server can't be reached.
// What it hears is checked against the protocol before anything reads it. Written here, so it meets
// the house's bar from birth.

import { z } from 'zod';
import type { ClientMessage, ServerMessage } from './protocol';

export interface Connection {
  /** Send now, if the line is open. What can't be sent is sent again after the next hello. */
  readonly send: (message: ClientMessage) => void;
  readonly close: () => void;
}

export interface Listener {
  readonly opened: () => void;
  readonly heard: (message: ServerMessage) => void;
  readonly lost: () => void;
}

const piece = {
  origin: z.string(),
  originStep: z.number().int().positive(),
  index: z.number().int().nonnegative(),
  count: z.number().int().positive(),
  text: z.string(),
};

const serverMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('welcome'), head: z.number().int().nonnegative() }),
  z.object({
    type: z.literal('shared'),
    pieces: z.array(z.object({ ...piece, seq: z.number().int().positive() })),
  }),
  z.object({
    type: z.literal('refused'),
    origin: z.string(),
    originStep: z.number().int(),
    reason: z.string(),
  }),
]);

/** A message from the server, or nothing when it isn't one. */
export const readServerMessage = (data: unknown): ServerMessage | undefined => {
  if (typeof data !== 'string') return undefined;
  try {
    const parsed = serverMessage.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

const FIRST_PAUSE_MS = 1000;
const LONGEST_PAUSE_MS = 30_000;

interface ConnectionState {
  socket: WebSocket | undefined;
  pause: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  closed: boolean;
}

/** Open a line to `url`, and keep it open until `close`. */
export const connect = (
  url: string,
  listener: Listener,
  socketOf: (url: string) => WebSocket = (to) => new WebSocket(to),
): Connection => {
  const line: ConnectionState = {
    socket: undefined,
    pause: FIRST_PAUSE_MS,
    timer: undefined,
    closed: false,
  };
  const later = () => {
    clearTimeout(line.timer);
    if (line.closed) return;
    line.timer = setTimeout(open, line.pause);
    line.pause = Math.min(line.pause * 2, LONGEST_PAUSE_MS);
  };
  const open = () => {
    if (line.closed) return;
    const socket = socketOf(url);
    line.socket = socket;
    socket.addEventListener('open', () => {
      line.pause = FIRST_PAUSE_MS;
      listener.opened();
    });
    socket.addEventListener('message', ({ data }) => {
      const message = readServerMessage(data);
      if (message !== undefined) listener.heard(message);
    });
    socket.addEventListener('close', () => {
      if (line.socket !== socket) return;
      line.socket = undefined;
      listener.lost();
      later();
    });
  };
  const online = () => {
    if (line.socket !== undefined) return;
    clearTimeout(line.timer);
    line.pause = FIRST_PAUSE_MS;
    open();
  };
  const offline = () => {
    line.socket?.close();
  };
  globalThis.addEventListener('online', online);
  globalThis.addEventListener('offline', offline);
  open();
  return {
    send: (message) => {
      if (line.socket?.readyState === WebSocket.OPEN) line.socket.send(JSON.stringify(message));
    },
    close: () => {
      line.closed = true;
      clearTimeout(line.timer);
      globalThis.removeEventListener('online', online);
      globalThis.removeEventListener('offline', offline);
      line.socket?.close();
    },
  };
};
