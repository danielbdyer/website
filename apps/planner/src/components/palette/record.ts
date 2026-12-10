// Records what search showed and what the person chose from it (EPIC.md Phase 5, step 5.1). Search
// records once each time the palette is used: when a result is chosen, or when the palette closes
// after something was typed. Nothing is recorded while the person types.

import { plannerOpenedEvent, retrievalSurfacedEvent } from '../../log/events';
import { searchRetrieval, targetOf } from '../../retrieval/shown';
import { search, type Entry, type Group } from '../../search';
import { storage } from '../../storage';
import type { AppData } from '../../types';
import { entriesOf } from './rows';

/** What has been typed in the open palette, and whether a result was chosen from it. */
let typed = { query: '', chosen: false };

/** Notes what is typed in the palette, to record when it closes. */
export const noteQuery = (query: string): void => {
  typed = { query, chosen: false };
};

/** Records what search showed and then the result the person chose. A command is not recorded. */
export const recordChoice = (entry: Entry, query: string, groups: readonly Group[]): void => {
  typed = { query, chosen: true };
  const target = targetOf(entry);
  if (target === undefined) return;
  const retrieval = searchRetrieval(crypto.randomUUID(), query, groups);
  void storage.record((who, at) => retrievalSurfacedEvent(who, at, retrieval));
  void storage.record((who, at) =>
    plannerOpenedEvent(who, at, { target, retrieval: retrieval.id }),
  );
};

/** Records what search showed when the palette closes without a choice, if anything was typed. Called
 *  once each time the palette closes, however it closes. */
export const recordClose = (data: AppData): void => {
  const { query, chosen } = typed;
  typed = { query: '', chosen: false };
  if (chosen || query.trim() === '') return;
  const pageNames = data.lists.map((page) => page.name);
  const groups = search([...entriesOf(data)], query, pageNames);
  const retrieval = searchRetrieval(crypto.randomUUID(), query, groups);
  void storage.record((who, at) => retrievalSurfacedEvent(who, at, retrieval));
};
