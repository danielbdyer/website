// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { logAdapter, type LogAdapter, type PlannerStorage } from './log/adapter'
import { openLog } from './log/idb'
import type { AppData } from './types'

/**
 * All persistence goes through this interface, so what keeps the planner can change without
 * touching the store or the UI. It is kept as a log in IndexedDB now (src/log): each change is
 * one small event, appended. localStorage is where the planner lived before the log; it is
 * brought in once from there, and kept there on a device where the log cannot open.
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

export const storage: LogAdapter = logAdapter(openLog(), {
  legacy: localStorageAdapter,
  onPersisted: announce,
})
