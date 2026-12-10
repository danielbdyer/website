// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Entry } from '../../search';
import { useStore } from '../../store';
import { revealBlock } from './reveal';

/** What each command does, given what was typed. */
const COMMANDS: Readonly<Record<string, (query: string) => void>> = {
  week: () => useStore.getState().setView({ name: 'week' }),
  review: () => useStore.getState().setReviewOpen(true),
  'theme:light': () => useStore.getState().setTheme('light'),
  'theme:dark': () => useStore.getState().setTheme('dark'),
  'theme:system': () => useStore.getState().setTheme('system'),
  'create-page': (query) => useStore.getState().addList(query.trim(), 'doc'),
};

/** Opens each collapsed toggle above a block that can be edited, then scrolls to the block. */
const goToBlock = (entry: Entry, blockId: string): void => {
  const { loc, ancestors = [] } = entry;
  if (loc) {
    ancestors
      .filter((ancestor) => ancestor.collapsed)
      .forEach((ancestor) => {
        useStore.getState().updateBlock(loc, ancestor.id, { collapsed: false }, ancestor.parentId);
      });
  }
  revealBlock([blockId, ...ancestors.map((ancestor) => ancestor.id)]);
};

/** Runs a result, its command or going to where it is, then closes the palette. It closes last, so
 *  a view it opens is known to be the palette's while it changes (src/app/recording.ts). */
export const runEntry = (entry: Entry, query: string): void => {
  const store = useStore.getState();
  // Going somewhere means out from under the review sheet, if it is up.
  if (entry.command !== 'review') store.setReviewOpen(false);
  if (entry.kind === 'command') COMMANDS[entry.command ?? '']?.(query);
  else {
    if (entry.view) store.setView(entry.view);
    if (entry.blockId) goToBlock(entry, entry.blockId);
  }
  store.setPalette(false);
};
