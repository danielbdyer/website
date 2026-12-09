// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect } from 'react';
import { useStore } from '../store';

/** True when the focused element's own undo stack should handle ⌘Z: text fields and editable blocks. */
function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const h = el as HTMLElement;
  if (h.isContentEditable || h.tagName === 'TEXTAREA') return true;
  if (h.tagName !== 'INPUT') return false;
  return !/^(checkbox|radio|button|submit|range|color)$/.test((h as HTMLInputElement).type);
}

/** True for ⌘ or Ctrl with this letter and without ⌥. The caller checks Shift. */
const chord = (e: KeyboardEvent, letter: string) =>
  (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === letter;

/**
 * ⌘K toggles search, unless text is selected in an editor. Then the format toolbar (or a page's
 * toolbar) uses ⌘K to add a link, so the palette stays closed.
 */
function search(e: KeyboardEvent) {
  if (document.querySelector('.fmt-bar')) return;
  const sel = globalThis.getSelection();
  if (sel && !sel.isCollapsed && isTypingTarget(document.activeElement)) return;
  e.preventDefault();
  useStore.getState().setPalette(!useStore.getState().palette);
}

/** ⌘Z / ⇧⌘Z step the document back and forward; while typing, the field's own undo takes precedence. */
function undoRedo(e: KeyboardEvent) {
  const store = useStore.getState();
  if (store.palette) return;
  if (isTypingTarget(document.activeElement) && store.lastChangeWasTyping()) return;
  e.preventDefault();
  if (e.shiftKey) store.redo();
  else store.undo();
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') useStore.getState().clearSelection();
  // ⌘J opens (or closes) voice and chat.
  if (chord(e, 'j') && !e.shiftKey) {
    e.preventDefault();
    useStore.getState().setAssistantOpen(!useStore.getState().assistantOpen);
    return;
  }
  if (chord(e, 'k') && !e.shiftKey) {
    search(e);
    return;
  }
  if (chord(e, 'z')) undoRedo(e);
}

function onDown(e: MouseEvent) {
  if (e.shiftKey || e.metaKey || e.ctrlKey) return;
  // A press on an already-selected row is the start of dragging the group; keep the selection.
  if (!(e.target as HTMLElement).closest('.grip, .slash-menu, .select-bar, .block-row.selected'))
    useStore.getState().clearSelection();
}

/**
 * Multi-block selection clears on Escape or any click away from the handles/menus.
 * ⌘Z / ⇧⌘Z step the document back and forward; while typing, the field's own undo takes precedence.
 */
export function useShortcuts() {
  useEffect(() => {
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, []);
}
