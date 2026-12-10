// Records, from the store's changes, what the person opens and when search closes (EPIC.md Phase 5,
// step 5.1). Started once at boot. A view the palette opens is recorded by the palette with the
// retrieval it came from, so a view that changes while the palette is open is left to it.

import { plannerOpenedEvent } from '../log/events';
import { recordClose } from '../components/palette/record';
import { isSameTarget, type Target } from '../retrieval/types';
import { targetOfView } from '../retrieval/shown';
import { storage } from '../storage';
import { useStore, type View } from '../store';

/** Returns the target a change of view opens, if it opens a new one. */
const openedBy = (view: View, previous: View): Target | undefined => {
  const target = targetOfView(view);
  const before = targetOfView(previous);
  return target !== undefined && (before === undefined || !isSameTarget(target, before))
    ? target
    : undefined;
};

/** Starts recording openings and searches. Returns a function that stops it. */
export const startRecording = (): (() => void) =>
  useStore.subscribe((state, previous) => {
    if (previous.palette && !state.palette) recordClose(state.data);
    if (state.view === previous.view || state.palette) return;
    const target = openedBy(state.view, previous.view);
    if (target !== undefined)
      void storage.record((who, at) => plannerOpenedEvent(who, at, { target }));
  });
