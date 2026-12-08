// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect } from 'react';
import { importWeekMeetings } from '../calendar';
import { hasHeavyImages, slimEmbedded } from '../covers';
import { isReviewSnoozed } from '../review';
import { useStore } from '../store';
import { signInLinkError } from '../supabase';

/** The sign-in link that opened this page was no good (used already, or expired): say so rather than land silently. */
export function useSignInLinkNotice() {
  useEffect(() => {
    if (!signInLinkError) return;
    useStore
      .getState()
      .notify('That sign-in link has expired or was already used. Send a new one.', {
        label: 'Sign in',
        run: () => useStore.getState().requestPanel('sync'),
      });
  }, []);
}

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
 * Pictures heavier than the screen needs (pasted in whole, or from before there was a budget)
 * are re-encoded a moment after they land, outside the undo history.
 */
export function useSlimImages() {
  useEffect(() => {
    let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
    let busy = false;
    const slim = async () => {
      if (busy) return;
      const { data } = useStore.getState();
      if (!hasHeavyImages(data)) return;
      busy = true;
      try {
        const next = await slimEmbedded(data);
        if (next && useStore.getState().data === data) useStore.getState().houseKeep(next);
      } finally {
        busy = false;
      }
    };
    const schedule = () => {
      globalThis.clearTimeout(timer);
      timer = globalThis.setTimeout(() => void slim(), 1500);
    };
    schedule();
    const unsubscribe = useStore.subscribe((s, prev) => {
      if (s.data !== prev.data) schedule();
    });
    return () => {
      globalThis.clearTimeout(timer);
      unsubscribe();
    };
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
