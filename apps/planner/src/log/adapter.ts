// The planner's storage, on its log (EPIC.md Phase 1). The store hands over the whole document
// on every change, as it always has; this adapter keeps the difference as one event and appends
// it, so a keystroke costs the size of the keystroke. Loading starts from the last checkpoint and
// folds the events after it. A planner kept by the old storage is brought in as the log's first
// event. Once the planner is shared (src/sync), what loading shows and what the server brings come
// from the sync, and each event written is handed to it on its way into the log. Written here, so it
// meets the house's bar from birth.

import type { DeviceView, SyncPort } from '../sync/client';
import type { AppData } from '../types';
import {
  type Attribution,
  authored,
  changedEvent,
  draftedEvent,
  type PlannerEvent,
  seededEvent,
  type NewEvent,
} from './events';
import type { LogStore } from './idb';
import { diff } from './ops';
import { EMPTY, type Projection, project } from './project';

/** What the store needs from storage (storage.ts), and what the log adds to it. */
export interface PlannerStorage {
  readonly load: () => Promise<AppData | null>;
  readonly save: (data: AppData) => Promise<void>;
}

export interface LogAdapter extends PlannerStorage {
  /** What sits on an "+ Add" line at `place`, kept from before. */
  readonly draft: (place: string) => string;
  /** Keep what sits on an "+ Add" line; an empty string clears it. */
  readonly saveDraft: (place: string, text: string) => Promise<void>;
  /** Run `act` with its changes written as `who`, and say why when an agent acts. */
  readonly as: <T>(who: Attribution, act: () => T) => T;
  /** Every event in the log, from the first. */
  readonly exportLog: () => Promise<readonly PlannerEvent[]>;
}

export interface LogOptions {
  /** Where a planner from before the log is kept: brought in once, and kept in its place on a
   *  device where the log cannot open, so the planner still works there. */
  readonly legacy?: PlannerStorage;
  /** Told the step of each event once it is committed: the bench listens here. */
  readonly onPersisted?: (step: number) => void;
  /** Events between checkpoints; a quiet spell checkpoints too. */
  readonly checkpointEvery?: number;
  readonly quietMs?: number;
  readonly now?: () => string;
  /** The planner shared between devices; absent, the planner is this device's alone. */
  readonly sync?: SyncPort;
  /** Told the planner whenever the server brings a change to it. */
  readonly onRemote?: (data: AppData) => void;
}

interface State {
  log: LogStore | undefined;
  last: AppData | undefined;
  drafts: Readonly<Record<string, string>>;
  committed: number;
  pending: number;
  sinceCheckpoint: number;
  who: Attribution;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** The log could not open on this device: the planner is kept in `legacy` instead. */
  fallen: boolean;
}

/** One adapter's settings and its state. The state is the adapter's own cell, made in
 *  `logAdapter` and moved on only by the steps below: nothing outside sees it change. */
interface Context {
  /** The log, or nothing on a device where it cannot open. */
  readonly opening: Promise<LogStore | undefined>;
  readonly state: State;
  readonly every: number;
  readonly quietMs: number;
  readonly now: () => string;
  readonly legacy: PlannerStorage | undefined;
  readonly onPersisted: ((step: number) => void) | undefined;
  readonly sync: SyncPort | undefined;
  readonly onRemote: ((data: AppData) => void) | undefined;
}

const RUNTIME: Attribution = { actor: 'runtime' };
const IMPORTED: Attribution = { actor: 'import:localStorage' };

/** Keep a projection beside the log, but only when nothing is still on its way in. */
const checkpoint = async (context: Context, log: LogStore): Promise<void> => {
  const { state } = context;
  if (state.pending > 0 || state.last === undefined) return;
  state.sinceCheckpoint = 0;
  await log.writeCheckpoint({
    document: { ...state.last },
    drafts: state.drafts,
    step: state.committed,
  });
};

const scheduleCheckpoint = (context: Context, log: LogStore): void => {
  const { state } = context;
  clearTimeout(state.timer);
  if (state.sinceCheckpoint >= context.every) {
    void checkpoint(context, log);
    return;
  }
  state.timer = setTimeout(() => void checkpoint(context, log), context.quietMs);
};

const append = async (context: Context, event: NewEvent): Promise<void> => {
  const { state } = context;
  if (state.fallen) return;
  // Handed to the sync before anything waits, so what the server brings meanwhile is laid under it.
  const shared = context.sync?.writing(event, state.last);
  state.pending = state.pending + 1;
  try {
    const log = state.log ?? (await context.opening);
    if (log === undefined) return;
    const step = await log.append(event);
    state.committed = Math.max(state.committed, step);
    shared?.(step);
    state.sinceCheckpoint = state.sinceCheckpoint + 1;
    context.onPersisted?.(step);
    scheduleCheckpoint(context, log);
  } finally {
    state.pending = state.pending - 1;
  }
};

/** The log, or nothing on a device where it cannot open (a browser that refuses IndexedDB). */
const tryOpenLog = async (opening: Promise<LogStore>): Promise<LogStore | undefined> => {
  try {
    return await opening;
  } catch {
    return;
  }
};

const loadProjection = (context: Context, projection: Projection): AppData | null => {
  const { state } = context;
  state.last = toAppData(projection.document);
  state.drafts = projection.drafts;
  state.committed = projection.step;
  return state.last ?? null;
};

/** A projection's document is the planner the store last handed over, or what the server brought,
 *  which the store migrates as it takes it (storage.ts). */
const toAppData = (document: Projection['document']): AppData | undefined =>
  document as AppData | undefined;

/** What the server brought, made the planner: the next save is a change from here. */
const applyRemote = (context: Context, shown: DeviceView): void => {
  const { state } = context;
  const data = toAppData(shown.document);
  if (data === undefined) return;
  state.last = data;
  state.drafts = shown.drafts;
  context.onRemote?.(data);
};

/** Through the sync, when the planner is shared: the shared planner, with this device's own on top. */
const fromSync = async (
  context: Context,
  log: LogStore,
  projection: Projection,
): Promise<AppData | null | undefined> => {
  const { state } = context;
  if (context.sync === undefined) return undefined;
  const shown = await context.sync.start(log, projection, (next) => {
    applyRemote(context, next);
  });
  if (shown.document === undefined) return undefined;
  state.last = toAppData(shown.document);
  state.drafts = shown.drafts;
  state.committed = projection.step;
  return state.last ?? null;
};

const load = async (context: Context): Promise<AppData | null> => {
  const { state } = context;
  const log = await context.opening;
  if (log === undefined) {
    state.fallen = true;
    return (await context.legacy?.load()) ?? null;
  }
  state.log = log;
  const from = (await log.readCheckpoint()) ?? EMPTY;
  const projection = project(await log.readAfter(from.step), from);
  const shared = await fromSync(context, log, projection);
  if (shared !== undefined) return shared;
  if (projection.document !== undefined) return loadProjection(context, projection);
  const before = await context.legacy?.load();
  if (before === null || before === undefined) return null;
  state.last = before;
  await append(context, seededEvent(IMPORTED, context.now(), { ...before }));
  return before;
};

const save = async (context: Context, data: AppData): Promise<void> => {
  const { state } = context;
  const last = state.last;
  state.last = data;
  if (state.fallen) {
    await context.legacy?.save(data);
    return;
  }
  if (last === undefined) {
    const who = state.who === authored ? RUNTIME : state.who;
    await append(context, seededEvent(who, context.now(), { ...data }));
    return;
  }
  const ops = diff(last, data);
  if (ops.length > 0) await append(context, changedEvent(state.who, context.now(), ops));
};

const saveDraft = async (context: Context, place: string, text: string): Promise<void> => {
  const { state } = context;
  if ((state.drafts[place] ?? '') === text) return;
  const { [place]: _old, ...rest } = state.drafts;
  state.drafts = text === '' ? rest : { ...rest, [place]: text };
  await append(context, draftedEvent(state.who, context.now(), place, text));
};

const withAttribution = <T>(context: Context, who: Attribution, act: () => T): T => {
  const { state } = context;
  const before = state.who;
  state.who = who;
  try {
    return act();
  } finally {
    state.who = before;
  }
};

const exportLog = async (context: Context): Promise<readonly PlannerEvent[]> => {
  const log = await context.opening;
  return log === undefined ? [] : log.readAfter(0);
};

/** A storage that writes the planner as a log, opened from `opening`. */
export const logAdapter = (opening: Promise<LogStore>, options: LogOptions = {}): LogAdapter => {
  const context: Context = {
    opening: tryOpenLog(opening),
    state: {
      log: undefined,
      last: undefined,
      drafts: {},
      committed: 0,
      pending: 0,
      sinceCheckpoint: 0,
      who: authored,
      timer: undefined,
      fallen: false,
    },
    every: options.checkpointEvery ?? 200,
    quietMs: options.quietMs ?? 2000,
    now: options.now ?? (() => new Date().toISOString()),
    legacy: options.legacy,
    onPersisted: options.onPersisted,
    sync: options.sync,
    onRemote: options.onRemote,
  };
  return {
    load: () => load(context),
    save: (data) => save(context, data),
    draft: (place) => context.state.drafts[place] ?? '',
    saveDraft: (place, text) => saveDraft(context, place, text),
    as: (who, act) => withAttribution(context, who, act),
    exportLog: () => exportLog(context),
  };
};
