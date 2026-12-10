// Stores the planner in its log (EPIC.md Phase 1). The store passes the whole document on every
// change, as it always has; this adapter diffs it against the last version and appends the difference
// as one event, so a keystroke costs the size of the keystroke. Loading starts from the last checkpoint
// and applies the events after it. A planner saved by the old storage is imported as the log's first
// event. Once the planner is shared (src/sync), loading and changes from the server go through the
// sync, and each event written is passed to the sync as it is appended. Discussions are folded separately
// from the document (src/discussion); the person's decisions and replies are appended through `discuss`.
// What the planner showed and what the person opened are appended through `record`, and change neither
// (src/retrieval).

import { EMPTY_DISCUSSIONS, foldDiscussion, isDiscussionEvent } from '../discussion/fold';
import { isShownOrOpened } from '../retrieval/events';
import type { DiscussionState } from '../discussion/types';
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

/** The storage interface the store uses (storage.ts). */
export interface PlannerStorage {
  readonly load: () => Promise<AppData | null>;
  readonly save: (data: AppData) => Promise<void>;
}

export interface LogAdapter extends PlannerStorage {
  /** Returns the saved draft at `place`. */
  readonly draft: (place: string) => string;
  /** Saves the draft at `place`; an empty string clears it. */
  readonly saveDraft: (place: string, text: string) => Promise<void>;
  /** Runs `act` and attributes the events it writes to `who`, with `who.because` for an agent. */
  readonly as: <T>(who: Attribution, act: () => T) => T;
  /** Returns every event in the log, in order. */
  readonly exportLog: () => Promise<readonly PlannerEvent[]>;
  /** Returns the schemas and discussions as this device last knew them. */
  readonly discussions: () => DiscussionState;
  /** Appends a discussion event that `write` makes, such as the person's decision, and applies it at
   *  once. An event of another kind is refused. */
  readonly discuss: (write: (who: Attribution, at: string) => NewEvent) => Promise<void>;
  /** Appends what the planner showed or what the person opened, which `write` makes. It changes
   *  neither the planner nor its discussions. An event of another kind is refused. */
  readonly record: (write: (who: Attribution, at: string) => NewEvent) => Promise<void>;
}

export interface LogOptions {
  /** The storage used before the log. Its planner is imported once. On a device where the log
   *  cannot open, the planner is saved here instead, so it still works. */
  readonly legacy?: PlannerStorage;
  /** Called with each event's step once it is committed. Used by the bench. */
  readonly onPersisted?: (step: number) => void;
  /** Events between checkpoints. A checkpoint is also written after `quietMs` with no change. */
  readonly checkpointEvery?: number;
  readonly quietMs?: number;
  readonly now?: () => string;
  /** Syncs the planner with other devices. Without it, the planner stays on this device. */
  readonly sync?: SyncPort;
  /** Called with the planner whenever a change is received from the server. */
  readonly onRemote?: (data: AppData) => void;
  /** Called with the schemas and discussions whenever they change. */
  readonly onDiscussions?: (state: DiscussionState) => void;
}

interface State {
  log: LogStore | undefined;
  last: AppData | undefined;
  drafts: Readonly<Record<string, string>>;
  discussions: DiscussionState;
  committed: number;
  pending: number;
  sinceCheckpoint: number;
  who: Attribution;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** True when the log could not open on this device; the planner is saved to `legacy` instead. */
  fallen: boolean;
}

/** One adapter's settings and mutable state. The state is created in `logAdapter` and changed
 *  only by the functions below; nothing outside can read it. */
interface Context {
  /** The log, or undefined on a device where it cannot open. */
  readonly opening: Promise<LogStore | undefined>;
  readonly state: State;
  readonly every: number;
  readonly quietMs: number;
  readonly now: () => string;
  readonly legacy: PlannerStorage | undefined;
  readonly onPersisted: ((step: number) => void) | undefined;
  readonly sync: SyncPort | undefined;
  readonly onRemote: ((data: AppData) => void) | undefined;
  readonly onDiscussions: ((state: DiscussionState) => void) | undefined;
}

const RUNTIME: Attribution = { actor: 'runtime' };
const IMPORTED: Attribution = { actor: 'import:localStorage' };

/** Writes a checkpoint of the current projection, unless an append is still in progress. */
const checkpoint = async (context: Context, log: LogStore): Promise<void> => {
  const { state } = context;
  if (state.pending > 0 || state.last === undefined) return;
  state.sinceCheckpoint = 0;
  await log.writeCheckpoint({
    document: { ...state.last },
    drafts: state.drafts,
    discussions: state.discussions,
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
  // Passed to the sync before the first await, so confirmed events received meanwhile apply before it.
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

/** Returns the log, or undefined on a device where it cannot open (a browser that blocks IndexedDB). */
const tryOpenLog = async (opening: Promise<LogStore>): Promise<LogStore | undefined> => {
  try {
    return await opening;
  } catch {
    return;
  }
};

/** Keeps the schemas and discussions and tells the listener, if they changed. */
const setDiscussions = (context: Context, discussions: DiscussionState): void => {
  const { state } = context;
  if (state.discussions === discussions) return;
  state.discussions = discussions;
  context.onDiscussions?.(discussions);
};

const loadProjection = (context: Context, projection: Projection): AppData | null => {
  const { state } = context;
  state.last = toAppData(projection.document);
  state.drafts = projection.drafts;
  state.committed = projection.step;
  setDiscussions(context, projection.discussions);
  return state.last ?? null;
};

/** Casts a projection's document to AppData. The document is the planner the store last saved or
 *  one received from the server, which the store migrates when it loads it (storage.ts). */
const toAppData = (document: Projection['document']): AppData | undefined =>
  document as AppData | undefined;

/** Applies a planner received from the server, so the next save is diffed against it. */
const applyRemote = (context: Context, shown: DeviceView): void => {
  const { state } = context;
  setDiscussions(context, shown.discussions);
  const data = toAppData(shown.document);
  if (data === undefined) return;
  state.last = data;
  state.drafts = shown.drafts;
  context.onRemote?.(data);
};

/** Loads through the sync when the planner is shared: the shared planner with pending events applied. */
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
  setDiscussions(context, shown.discussions);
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

const discuss = async (
  context: Context,
  write: (who: Attribution, at: string) => NewEvent,
): Promise<void> => {
  const event = write(context.state.who, context.now());
  if (!isDiscussionEvent(event)) throw new Error(`${event.kind} is not a discussion event.`);
  setDiscussions(context, foldDiscussion(context.state.discussions, event));
  await append(context, event);
};

const record = async (
  context: Context,
  write: (who: Attribution, at: string) => NewEvent,
): Promise<void> => {
  const event = write(context.state.who, context.now());
  if (!isShownOrOpened(event)) throw new Error(`${event.kind} is not a retrieval or an opening.`);
  await append(context, event);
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

/** Creates a storage that writes the planner to the log that `opening` opens. */
export const logAdapter = (opening: Promise<LogStore>, options: LogOptions = {}): LogAdapter => {
  const context: Context = {
    opening: tryOpenLog(opening),
    state: {
      log: undefined,
      last: undefined,
      drafts: {},
      discussions: EMPTY_DISCUSSIONS,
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
    onDiscussions: options.onDiscussions,
  };
  return {
    load: () => load(context),
    save: (data) => save(context, data),
    draft: (place) => context.state.drafts[place] ?? '',
    saveDraft: (place, text) => saveDraft(context, place, text),
    as: (who, act) => withAttribution(context, who, act),
    exportLog: () => exportLog(context),
    discussions: () => context.state.discussions,
    discuss: (write) => discuss(context, write),
    record: (write) => record(context, write),
  };
};
