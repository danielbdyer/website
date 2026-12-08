// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect } from 'react';
import { importWeekMeetings } from '../calendar';
import {
  carryImages,
  hasEmbeddedImages,
  hasHeavyImages,
  migrateCovers,
  slimEmbedded,
} from '../covers';
import { isReviewSnoozed } from '../review';
import { onServer } from '../storage';
import { useStore } from '../store';

/**
 * A tab left open into a new week rolls over on its own: checked every minute and whenever
 * the tab comes back into view, so the review is up by the time anyone looks. A rollover also
 * fetches the new week's meetings.
 */
export function useRollover() {
  useEffect(() => {
    const check = () => {
      if (!useStore.getState().rolloverNow()) return;
      if (useStore.getState().data.settings.calendar) void importWeekMeetings(false);
    };
    const timer = globalThis.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    globalThis.addEventListener('focus', check);
    return () => {
      globalThis.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      globalThis.removeEventListener('focus', check);
    };
  }, []);
}

/**
 * A week was archived and not yet reviewed, however that happened (load, sync, or the timer):
 * the review floats up, unless "Later" was pressed today.
 */
export function useReviewPrompt(pendingId: string | null) {
  useEffect(() => {
    if (pendingId && !isReviewSnoozed(pendingId)) useStore.getState().setReviewOpen(true);
  }, [pendingId]);
}

/**
 * `work` run a moment after the planner settles, and again a moment after each change to the
 * document; never two at once. Gives back the way to stop.
 */
const afterEachSettle = (work: () => Promise<void>): (() => void) => {
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await work();
    } finally {
      busy = false;
    }
  };
  const schedule = () => {
    globalThis.clearTimeout(timer);
    timer = globalThis.setTimeout(() => void run(), 1500);
  };
  schedule();
  const unsubscribe = useStore.subscribe((s, prev) => {
    if (s.data !== prev.data) schedule();
  });
  return () => {
    globalThis.clearTimeout(timer);
    unsubscribe();
  };
};

/**
 * Pictures heavier than the screen needs (pasted in whole, or from before there was a budget)
 * are re-encoded a moment after they land, outside the undo history.
 */
export function useSlimImages() {
  useEffect(
    () =>
      afterEachSettle(async () => {
        const { data } = useStore.getState();
        if (!hasHeavyImages(data)) return;
        const next = await slimEmbedded(data);
        if (next && useStore.getState().data === data) useStore.getState().houseKeep(next);
      }),
    [],
  );
}

/**
 * Pictures still held in the document as data URLs (just added, or from before there was a
 * server) are sent to the planner's server a moment after the planner settles, once they've been
 * slimmed, and swapped for their link there, outside the undo history. Whatever was typed
 * meanwhile stays. A device offline keeps its data URLs and tries again at the next change.
 */
export function useHostImages() {
  useEffect(() => {
    if (onServer('/') === undefined) return;
    return afterEachSettle(async () => {
      const { data } = useStore.getState();
      if (!hasEmbeddedImages(data) || hasHeavyImages(data)) return;
      try {
        const next = await migrateCovers(data);
        if (!next) return;
        const now = useStore.getState().data;
        const carried = carryImages(data, next, now);
        if (carried !== now) useStore.getState().houseKeep(carried);
      } catch {
        // Offline, or the server said no: the data URLs stay, and the next change tries again.
      }
    });
  }, []);
}

/**
 * New week (or first run after connecting): try a silent meeting import.
 * If it needs a sign-in click, WeekView shows the button instead.
 */
export function useMeetingImport() {
  useEffect(() => {
    const { data } = useStore.getState();
    const cfg = data.settings.calendar;
    if (cfg && cfg.lastImport !== data.week.start) void importWeekMeetings(false);
  }, []);
}
