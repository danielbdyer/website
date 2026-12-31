// The WebSocket connection to the planner's server. After a drop it reconnects at once when the
// browser reports it is back online, and otherwise after a delay that doubles on each failed attempt.
// Incoming messages are validated against the protocol before anything reads them.

import { z } from 'zod';
import type { ClientMessage, ServerMessage } from './protocol';

export interface Connection {
  /** Sends now if the socket is open. Anything that cannot be sent is resent after the next hello. */
  readonly send: (message: ClientMessage) => void;
  readonly close: () => void;
}

export interface Listener {
  readonly opened: () => void;
  readonly heard: (message: ServerMessage) => void;
  readonly lost: () => void;
  /** Called when the page is hidden or closing, so typing that is waiting is sent now. */
  readonly hiding: () => void;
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
    type: z.literal('snapshot'),
    seq: z.number().int().positive(),
    index: z.number().int().nonnegative(),
    count: z.number().int().positive(),
    text: z.string(),
  }),
  z.object({
    type: z.literal('refused'),
    origin: z.string(),
    originStep: z.number().int(),
    reason: z.string(),
  }),
]);

/** Parses a message from the server; returns undefined if it is not valid. */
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

/** Opens a WebSocket to `url` and reconnects it until `close` is called. */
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
  const visibility = () => {
    if (document.visibilityState === 'hidden') listener.hiding();
  };
  document.addEventListener('visibilitychange', visibility);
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
      document.removeEventListener('visibilitychange', visibility);
      globalThis.removeEventListener('online', online);
      globalThis.removeEventListener('offline', offline);
      line.socket?.close();
    },
  };
};
