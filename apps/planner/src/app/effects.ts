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
 * Rolls the week over when a tab stays open into a new week. Checks every minute and whenever the
 * tab becomes visible, so the review is ready when someone looks. A rollover also imports the new
 * week's meetings.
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
 * Opens the review when a week was archived and not yet reviewed (on load, after sync, or from the
 * timer), unless "Later" was pressed today.
 */
export function useReviewPrompt(pendingId: string | null) {
  useEffect(() => {
    if (pendingId && !isReviewSnoozed(pendingId)) useStore.getState().setReviewOpen(true);
  }, [pendingId]);
}

/**
 * Runs `work` shortly after mount, and again shortly after each change to the document, never two
 * runs at once. Returns a function that stops it.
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
 * Re-encodes images larger than the screen needs (pasted at full size, or added before the size
 * budget existed) shortly after they are added, outside the undo history.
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
 * Uploads images still stored in the document as data URLs (just added, or added before there was
 * a server) once they have been re-encoded, and replaces each with its URL, outside the undo
 * history. Text typed in the meantime is kept. When offline, the data URLs stay and the upload is
 * retried at the next change.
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
        // Offline, or the server refused: keep the data URLs and retry at the next change.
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
