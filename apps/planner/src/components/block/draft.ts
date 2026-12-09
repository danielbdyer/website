// What sits on an "+ Add" line is kept as it is typed, so a closed tab or a crash loses nothing
// (INV-PLN-001). Each keystroke is a `planner.drafted` event in the log; entering the line, or
// clearing it, keeps an empty draft. Written here, so it meets the house's bar from birth.

import { useState } from 'react';
import { storage } from '../../storage';
import type { Loc } from '../../store';

/** The "+ Add" line's place: where it adds, and under which block. `day:mon`, `list:abc:def`. */
export const draftPlace = (loc: Loc, parentId: string | undefined): string =>
  [...Object.values(loc), ...(parentId === undefined ? [] : [parentId])].join(':');

const ignoreSaveFailure = () => {
  // A draft that could not be kept stays on the line; the text is still the person's to enter.
};

/** The text on the "+ Add" line at `place`, kept from before, and a setter that keeps it. */
export const useDraft = (place: string): readonly [string, (next: string) => void] => {
  const [text, setText] = useState(() => storage.draft(place));
  const keep = (next: string) => {
    setText(next);
    storage.saveDraft(place, next).catch(ignoreSaveFailure);
  };
  return [text, keep];
};
