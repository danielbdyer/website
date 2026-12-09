// Saves the draft on an "+ Add" line as it is typed, so a closed tab or a crash loses nothing
// (INV-PLN-001). Each keystroke writes a `planner.drafted` event to the log; entering the draft as a
// block, or clearing it, saves an empty draft.

import { useState } from 'react';
import { storage } from '../../storage';
import type { Loc } from '../../store';

/** Returns the key of a "+ Add" line: its location and parent block, e.g. `day:mon` or `list:abc:def`. */
export const draftPlace = (loc: Loc, parentId: string | undefined): string =>
  [...Object.values(loc), ...(parentId === undefined ? [] : [parentId])].join(':');

const ignoreSaveFailure = () => {
  // If the draft can't be saved, the text stays in the field and can still be entered.
};

/** Returns the saved draft for the "+ Add" line at `place`, and a setter that updates and saves it. */
export const useDraft = (place: string): readonly [string, (next: string) => void] => {
  const [text, setText] = useState(() => storage.draft(place));
  const keep = (next: string) => {
    setText(next);
    storage.saveDraft(place, next).catch(ignoreSaveFailure);
  };
  return [text, keep];
};
