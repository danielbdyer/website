// Holds which discussions the review panel shows, and sends the person's decisions and replies
// (EPIC.md Phase 4). The list is fixed when the panel opens, so deciding on one never brings in
// another. It holds at most three (INV-PLN-012).

import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  retrievalSurfacedEvent,
  schemaChosenEvent,
  schemaWithdrawnEvent,
} from '../../log/events';
import { reviewRetrieval } from '../../retrieval/review';
import { reviewQueue } from '../../discussion/review';
import type { DecisionKind, DiscussionState } from '../../discussion/types';
import { onDiscussionsChange, storage } from '../../storage';

interface Panel {
  /** The ids of the discussions shown, or null when the panel is closed. */
  readonly ids: readonly string[] | null;
  /** When the panel opened, as an ISO date. */
  readonly openTime: string;
  readonly open: () => void;
  readonly close: () => void;
}

export const usePanel = create<Panel>()((set) => ({
  ids: null,
  openTime: '',
  open: () => {
    const now = new Date().toISOString();
    const ids = reviewQueue(storage.discussions(), now).map(({ id }) => id);
    set({ ids, openTime: now });
    // What the panel shows is recorded as one retrieval (EPIC.md Phase 5, INV-PLN-016).
    const retrieval = reviewRetrieval(crypto.randomUUID(), ids);
    void storage.record((who, at) => retrievalSurfacedEvent(who, at, retrieval));
  },
  close: () => set({ ids: null }),
}));

/** Returns the schemas and discussions, and renders again when they change. */
export const useDiscussions = (): DiscussionState =>
  useSyncExternalStore(onDiscussionsChange, storage.discussions);

export const decide = (discussion: string, suggestion: string, kind: DecisionKind) =>
  storage.discuss((who, at) => discussionDecidedEvent(who, at, discussion, suggestion, kind));

export const reply = (discussion: string, text: string) =>
  storage.discuss((who, at) =>
    discussionCommentedEvent(who, at, discussion, {
      id: crypto.randomUUID(),
      text,
      suggestions: [],
    }),
  );

export const chooseSchema = (schema: string) =>
  storage.discuss((who, at) => schemaChosenEvent(who, at, schema));

/** Sets a proposed schema aside, so it is no longer shown. */
export const withdrawSchema = (schema: string) =>
  storage.discuss((who, at) => schemaWithdrawnEvent(who, at, schema));

/** Returns the name shown for who wrote a comment. */
export const speakerName = (actor: string): string => {
  if (actor.startsWith('author:')) return 'You';
  if (actor === 'agent:claude') return 'Claude';
  return actor.startsWith('agent:') ? actor.slice('agent:'.length) : actor;
};

export const DECISION_LABELS: Readonly<Record<DecisionKind, string>> = {
  accepted: 'Accepted',
  declined: 'Declined',
  revised: 'Revised',
  later: 'Later',
};
