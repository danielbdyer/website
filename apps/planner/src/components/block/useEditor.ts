// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useEffectEvent, useRef } from 'react';
import { placeCaret } from '../../caret';
import { useStore } from '../../store';
import type { Block } from '../../types';

/** The time a calendar import writes ahead of a meeting's title, with the space after it. */
const TIME_PREFIX = /^<b>[^<]*<\/b>\s*/;

/** The meeting time an imported block's editor leaves out, while times are hidden. */
function useHiddenTime(block: Block): string {
  const hideTimes = useStore((s) => !!s.data.settings.hideMeetingTimes);
  // An imported meeting keeps its time in the text as a leading <b>. With times hidden the editor shows the
  // title alone, because a hidden element inside contentEditable throws the browser's editing commands off
  // (a link applied beside one came out empty), and the time goes back on ahead of whatever is saved.
  return hideTimes && block.eventId ? (TIME_PREFIX.exec(block.text)?.[0] ?? '') : '';
}

/**
 * The block's editor: the element, the text it shows, and how what is typed there goes back into
 * the block (`withTime`). When the store asks for the caret in this block it lands here, and
 * `onSlash` opens the slash menu on a "/" already there.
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
    // A caret request follows a change made on the block's behalf (a merge, a paste), so the text
    // is brought up to date first even while the block is the one being typed in.
    if (el.innerHTML !== shownText) el.innerHTML = shownText;
    placeCaret(el, focusAt ?? 'end');
    useStore.getState().clearFocus();
    // A "/" typed on the page's trailing line arrives here as this block's text: open the menu for it.
    const plain = el.textContent ?? '';
    if (plain.startsWith('/')) openSlash(plain.slice(1).trim().toLowerCase());
  }, [focusId, focusAt, block.id, shownText]);

  return { editorRef, withTime: (html: string) => hiddenTime + html };
}
