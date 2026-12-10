// Builds a retrieval from the results search or the review panel shows, in their order (INV-PLN-016).
// Also finds the page, week or task a view opens. Pure.

import type { Entry, Group } from '../search';
import type { View } from '../store';
import type { ReviewRetrieval, SearchRetrieval, Target } from './types';

/** Returns what choosing a search result opens, or undefined for a command. */
export const targetOf = (entry: Entry): Target | undefined => {
  switch (entry.kind) {
    case 'block': {
      return entry.blockId === undefined ? undefined : { kind: 'block', id: entry.blockId };
    }
    case 'page': {
      return entry.view?.name === 'list' ? { kind: 'page', id: entry.view.listId } : undefined;
    }
    case 'week': {
      return entry.view?.name === 'archive' ? { kind: 'week', id: entry.view.weekId } : undefined;
    }
    case 'task': {
      return { kind: 'task', id: entry.id.slice('t:'.length) };
    }
    case 'command': {
      return undefined;
    }
  }
};

/** The retrieval for what search listed, in the order shown, with its commands left out. */
export const searchRetrieval = (
  id: string,
  query: string,
  groups: readonly Group[],
): SearchRetrieval => ({
  id,
  shownIn: 'search',
  query: query.trim(),
  candidates: groups.flatMap((group) => group.entries.flatMap((entry) => targetOf(entry) ?? [])),
});

/** The retrieval for the discussions the review panel shows, in the order shown. */
export const reviewRetrieval = (id: string, discussions: readonly string[]): ReviewRetrieval => ({
  id,
  shownIn: 'review',
  candidates: discussions,
});

/** Returns the target a view opens: a page or an archived week. The current week and the guide are
 *  not recorded. */
export const targetOfView = (view: View): Target | undefined => {
  switch (view.name) {
    case 'list': {
      return { kind: 'page', id: view.listId };
    }
    case 'archive': {
      return { kind: 'week', id: view.weekId };
    }
    case 'week':
    case 'guide': {
      return undefined;
    }
  }
};
