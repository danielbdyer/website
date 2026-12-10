// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { logAdapter, type LogAdapter, type PlannerStorage } from './log/adapter'
import { openLog } from './log/idb'
import { syncClient } from './sync/client'
import { connect } from './sync/connection'
import { showStatus } from './sync/status'
import type { AppData } from './types'

/**
 * All persistence goes through this interface, so what keeps the planner can change without
 * touching the store or the UI. It is kept as a log in IndexedDB now (src/log): each change is
 * one small event, appended. localStorage is where the planner lived before the log; it is
 * brought in once from there, and kept there on a device where the log cannot open. Where the
 * build has a server to share with (src/sync), each event is also sent there, and what the
 * person's other devices wrote comes back through `onRemoteChange`.
 */
export type StorageAdapter = PlannerStorage

const KEY = 'badumching:data'

export const localStorageAdapter: StorageAdapter = {
  load: () => {
    try {
      const raw = localStorage.getItem(KEY)
      return Promise.resolve(raw ? (JSON.parse(raw) as AppData) : null)
    } catch {
      return Promise.resolve(null)
    }
  },
  save: (data) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data))
      return Promise.resolve()
    } catch (error: unknown) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)))
    }
  },
}

/** Told to the page each time an event is committed: the keystroke bench listens for it. */
export const PERSISTED = 'planner:persisted'

const announce = (step: number) => {
  // Outside a page (a worker, a test) there is no one to tell.
  if (typeof globalThis.dispatchEvent !== 'function') return
  globalThis.dispatchEvent(new CustomEvent(PERSISTED, { detail: { step } }))
}

/** The server to share with: VITE_SYNC_URL, or the Worker's /sync that serves a built planner. */
const SYNC_PATH = (import.meta.env.VITE_SYNC_URL as string | undefined) ?? (import.meta.env.PROD ? '/sync' : undefined)

const socketUrl = (path: string): string => {
  const url = new URL(path, globalThis.location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

/** Where the planner's server keeps something, such as an image (`/images/<sha-256>`); nothing when
 *  this build has no server. */
export const onServer = (path: string): string | undefined =>
  SYNC_PATH === undefined ? undefined : new URL(path, new URL(SYNC_PATH, globalThis.location.href)).href

const remoteListeners: { current: ((data: AppData) => void) | undefined } = { current: undefined }

/** Hear each change the person's other devices make, once the planner is loaded. */
export const onRemoteChange = (listener: (data: AppData) => void): void => {
  remoteListeners.current = listener
}

const sync =
  SYNC_PATH === undefined || typeof WebSocket === 'undefined'
    ? undefined
    : syncClient({ connect: (listener) => connect(socketUrl(SYNC_PATH), listener), onStatus: showStatus })

const discussionListeners = new Set<() => void>()

/** Hear each change to the schemas and discussions, from this device or another. Returns a function
 *  that stops listening. Read them with `storage.discussions()`. */
export const onDiscussionsChange = (listener: () => void): (() => void) => {
  discussionListeners.add(listener)
  return () => discussionListeners.delete(listener)
}

export const storage: LogAdapter = logAdapter(openLog(), {
  legacy: localStorageAdapter,
  onPersisted: announce,
  ...(sync === undefined ? {} : { sync }),
  onRemote: (data) => remoteListeners.current?.(data),
  onDiscussions: () => {
    for (const listener of discussionListeners) listener()
  },
})
