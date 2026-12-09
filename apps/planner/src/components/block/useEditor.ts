// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useEffectEvent, useRef } from 'react';
import { placeCaret } from '../../caret';
import { useStore } from '../../store';
import type { Block } from '../../types';

/** The time a calendar import writes ahead of a meeting's title, with the space after it. */
const TIME_PREFIX = /^<b>[^<]*<\/b>\s*/;

/** Returns the meeting time to hide from an imported block's editor while times are hidden, or ''. */
function useHiddenTime(block: Block): string {
  const hideTimes = useStore((s) => !!s.data.settings.hideMeetingTimes);
  // An imported meeting stores its time in the text as a leading <b>. With times hidden, the editor shows
  // only the title, because a hidden element inside contentEditable breaks the browser's editing commands
  // (a link added next to one came out empty). `withTime` puts the time back before saving.
  return hideTimes && block.eventId ? (TIME_PREFIX.exec(block.text)?.[0] ?? '') : '';
}

/**
 * Sets up the block's editor. Returns its ref and `withTime`, which adds back any hidden time before
 * the text is saved. When the store requests the caret in this block, it is placed here, and
 * `onSlash` opens the slash menu if the text starts with "/".
 */
export function useEditor(block: Block, onSlash: (query: string) => void) {
  const editorRef = useRef<HTMLDivElement>(null);
  const focusId = useStore((s) => s.focusId);
  const focusAt = useStore((s) => s.focusAt);
  const openSlash = useEffectEvent(onSlash);
  const hiddenTime = useHiddenTime(block);
  const shownText = hiddenTime ? block.text.slice(hiddenTime.length) : block.text;

  // The editor is uncontrolled: seed its HTML, and re-sync only while it isn't
  // being typed in (a recurring to-do's text can change from another day).
  // Re-rendering from props while focused would reset the caret on every keystroke.
  useEffect(() => {
    const el = editorRef.current;
    if (el && document.activeElement !== el && el.innerHTML !== shownText) el.innerHTML = shownText;
  }, [shownText]);

  useEffect(() => {
    const el = editorRef.current;
    if (focusId !== block.id || !el) return;
    // A caret request follows a change made for the block (a merge, a paste), so update the text
    // first, even while the block is focused.
    if (el.innerHTML !== shownText) el.innerHTML = shownText;
    placeCaret(el, focusAt ?? 'end');
    useStore.getState().clearFocus();
    // A "/" typed into the page's add line becomes this block's text: open the slash menu for it.
    const plain = el.textContent ?? '';
    if (plain.startsWith('/')) openSlash(plain.slice(1).trim().toLowerCase());
  }, [focusId, focusAt, block.id, shownText]);

  return { editorRef, withTime: (html: string) => hiddenTime + html };
}
