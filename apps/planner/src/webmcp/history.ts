// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../store';
import { toolError, type ToolSpec } from './spec';

/**
 * A change made through a tool, as the undo stack saw it: how many steps it took, and the serials of
 * its first and last step, which is how the steps are recognised later whatever else the stack did.
 */
interface Action {
  tool: string;
  summary: string;
  steps: number;
  first: number;
  top: number;
}

/** Tool calls that changed the document, newest last; `undo_last` takes them off, `redo_last` puts them back. */
let actions: readonly Action[] = [];
/** Each with where the history stood when it was undone; redo only holds while it still stands there. */
let undone: readonly (Action & { serial: number; depth: number })[] = [];

/** Remember what a tool call changed, if anything, counting from the serial the history stood at before it. */
function recordAction(tool: string, summary: string, before: number) {
  const store = useStore.getState();
  const steps = store.historySince(before);
  if (!steps) return;
  const top = store.historySerial();
  actions = [...actions, { tool, summary, steps, first: top - steps + 1, top }];
  undone = [];
}

const UNTRACKED = new Set(['undo_last', 'redo_last']);

/** A tool, with changes to the document remembered so undo_last can take a whole call back. */
export function recordForUndo(spec: ToolSpec): ToolSpec {
  if (spec.annotations?.readOnlyHint || UNTRACKED.has(spec.name)) return spec;
  return {
    ...spec,
    execute: async (args) => {
      const before = useStore.getState().historySerial();
      let result: string;
      try {
        result = await spec.execute(args);
      } catch (error) {
        // Whatever a failed call did get done is still one thing undo_last can take back.
        recordAction(spec.name, `What "${spec.name}" changed before it failed`, before);
        throw error;
      }
      recordAction(spec.name, result, before);
      return result;
    },
  };
}

/** Undo step by step until the call's first step is gone; how many steps that took. */
function undoBackTo(first: number, taken = 0): number {
  return useStore.getState().historyHas(first) && useStore.getState().undo()
    ? undoBackTo(first, taken + 1)
    : taken;
}

/** Redo up to the call's own number of steps, stopping when there is nothing left to redo. */
function redoUpTo(steps: number, taken = 0): number {
  return taken < steps && useStore.getState().redo() ? redoUpTo(steps, taken + 1) : taken;
}

/** The first line of what a call answered, without its closing stop or colon. */
const firstLine = (summary: string) => summary.split('\n')[0].replace(/[.:]$/, '');

export const undoLastTool: ToolSpec = {
  name: 'undo_last',
  description:
    'Put back the last change made through these tools, whole: an add, a batch, a move, a plan. Say what was undone. If things were changed by hand since, undoing would take those changes too, so it stops and says so unless force is true. Call again to undo the change before that.',
  inputSchema: {
    type: 'object',
    properties: {
      force: {
        type: 'boolean',
        description:
          'true to undo even though later hand-made changes go with it. Only after the user says so.',
      },
    },
  },
  execute: ({ force }) => {
    const store = useStore.getState();
    const last = actions.at(-1);
    if (!last) return 'Nothing to put back: no change has been made through these tools yet.';
    if (!store.historyHas(last.top) || !store.historyHas(last.first)) {
      actions = actions.slice(0, -1);
      return `"${last.tool}" can no longer be put back: it was already undone by hand (⌘Z), or the history has moved on since (a sync, a new week, or too many changes). Change it by hand instead.`;
    }
    const later = store.historySince(last.top);
    if (later > 0 && force !== true) {
      throw toolError(
        `${later} change${later === 1 ? '' : 's'} made by hand since would be undone too. Ask, then call again with force: true to go ahead, or change it by hand instead.`,
      );
    }
    const taken = undoBackTo(last.first);
    // A weekend head start taken back leaves the review sheet showing a week that is no longer up for review.
    if (last.tool === 'start_next_week') useStore.getState().setReviewOpen(false);
    actions = actions.slice(0, -1);
    undone = [
      ...undone,
      {
        ...last,
        serial: useStore.getState().historySerial(),
        depth: useStore.getState().historyLength(),
      },
    ];
    return `Put back: ${firstLine(last.summary)}${later > 0 ? ` (and ${later} later hand-made change${later === 1 ? '' : 's'})` : ''}. ${taken} step${taken === 1 ? '' : 's'} undone.`;
  },
};

export const redoLastTool: ToolSpec = {
  name: 'redo_last',
  description:
    'Do the last undone tool change again, whole. Only works right after undo_last, before anything else changes.',
  inputSchema: { type: 'object', properties: {} },
  execute: () => {
    const last = undone.at(-1);
    if (!last) return 'Nothing to redo.';
    const before = useStore.getState().historySerial();
    const stands = before === last.serial && useStore.getState().historyLength() === last.depth;
    const taken = stands ? redoUpTo(last.steps) : 0;
    undone = undone.slice(0, -1);
    if (!taken)
      return 'That change cannot be redone any more: something else changed since it was undone.';
    actions = [
      ...actions,
      {
        tool: last.tool,
        summary: last.summary,
        steps: taken,
        first: before + 1,
        top: useStore.getState().historySerial(),
      },
    ];
    return `Done again: ${firstLine(last.summary)}.`;
  },
};
