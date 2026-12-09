// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { KeyboardEvent } from 'react';
import { caretOnEdgeLine, moveCaretVertically } from '../../caret';
import { isEnter } from '../../keys';
import { useStore } from '../../store';
import { applyType, lineOf, linkGoal, type Line } from './actions';
import type { Item } from './item';
import { backspaceKey, deleteKey, enterKey } from './lineKeys';
import type { Picker } from './picker';
import { MD_SHORTCUTS, shortcutAlign, shortcutType } from './shortcuts';

export type KeyEvent = KeyboardEvent<HTMLDivElement>;

/** A key press in a block, with the block's plain text and its index among its siblings. */
export type Press = Line & { readonly plain: string; readonly index: number };

/** Handles one kind of key press; returns true when it handled the press, so no later handler runs. */
export type LineKey = (e: KeyEvent, press: Press) => boolean;

const isVertical = (e: KeyEvent) => e.key === 'ArrowUp' || e.key === 'ArrowDown';

/** ↑ ↓ move through an open picker, Enter or Tab takes the highlighted option, Esc closes it. */
function pickerKey<T>(e: KeyEvent, picker: Picker<T>, take: (option: T) => void): boolean {
  if (!picker.open) return false;
  if (isVertical(e)) {
    e.preventDefault();
    picker.step(e.key === 'ArrowDown' ? 1 : -1);
    return true;
  }
  if (isEnter(e) || e.key === 'Tab') {
    e.preventDefault();
    const option = picker.options[picker.index] ?? picker.options[0];
    if (option !== undefined) take(option);
    return true;
  }
  if (e.key === 'Escape') {
    picker.hide();
    return true;
  }
  return false;
}

const pickerKeys: LineKey = (e, line) =>
  pickerKey(e, line.goalPick, (g) => linkGoal(line, g, true)) ||
  pickerKey(e, line.slash, (o) => applyType(line, o.type));

const markdownKey: LineKey = (e, line) => {
  if (e.key !== ' ') return false;
  const hit = MD_SHORTCUTS.find(([re]) => re.test(line.plain));
  if (!hit) return false;
  e.preventDefault();
  applyType(line, hit[1]);
  return true;
};

// ⌥↑ / ⌥↓ (Alt on Windows) moves the block a place up or down among its siblings.
const nudgeKey: LineKey = (e, { loc, block, parentId }) => {
  if (!e.altKey || !isVertical(e)) return false;
  e.preventDefault();
  const s = useStore.getState();
  s.shiftBlock(loc, block.id, e.key === 'ArrowUp' ? -1 : 1, parentId);
  s.setFocus(block.id);
  return true;
};

// Plain ↑ / ↓ on the first or last line step into the line above or below.
const arrowKey: LineKey = (e, { el }) => {
  if (!isVertical(e) || e.shiftKey || e.metaKey || e.ctrlKey) return false;
  if (moveCaretVertically(el, e.key === 'ArrowUp' ? 'up' : 'down')) e.preventDefault();
  return true;
};

// ⇧↓ / ⇧↑ at the top or bottom of the text selects blocks, since text can't be selected across blocks.
const selectLinesKey: LineKey = (e, { el, block, loc, parentId, siblings, index }) => {
  if (!isVertical(e) || !e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return false;
  const down = e.key === 'ArrowDown';
  if (!caretOnEdgeLine(el, down ? 'bottom' : 'top')) return true;
  e.preventDefault();
  // Stop here: the selection bar handles the same keys once nothing is focused.
  e.stopPropagation();
  const neighbour = siblings[index + (down ? 1 : -1)];
  const me = { id: block.id, loc, parentId };
  useStore.getState().setSelection(neighbour ? [me, { id: neighbour.id, loc, parentId }] : [me]);
  el.blur();
  globalThis.getSelection()?.removeAllRanges();
  return true;
};

const shortcutKey: LineKey = (e, { loc, block, parentId }) => {
  const s = useStore.getState();
  const shortcut = shortcutType(e);
  if (shortcut) {
    e.preventDefault();
    s.convertBlock(loc, block.id, shortcut === block.type ? 'text' : shortcut, parentId);
    return true;
  }
  const aligned = shortcutAlign(e);
  if (!aligned) return false;
  e.preventDefault();
  s.updateBlock(loc, block.id, { align: aligned.align }, parentId);
  return true;
};

const tabKey: LineKey = (e, { loc, block, parentId, index }) => {
  if (e.key !== 'Tab') return false;
  e.preventDefault();
  const s = useStore.getState();
  if (e.shiftKey) {
    if (parentId) {
      s.outdentBlock(loc, block.id, parentId);
      s.setFocus(block.id);
    }
  } else if (index > 0) {
    s.indentBlock(loc, block.id, parentId);
    s.setFocus(block.id);
  }
  return true;
};

/** Tried in order; the first handler that returns true handles the press. */
const LINE_KEYS: readonly LineKey[] = [
  pickerKeys,
  markdownKey,
  nudgeKey,
  arrowKey,
  selectLinesKey,
  shortcutKey,
  tabKey,
  enterKey,
  backspaceKey,
  deleteKey,
];

export function onLineKeyDown(e: KeyEvent, item: Item) {
  const line = lineOf(item);
  if (!line) return;
  const plain = line.el.textContent ?? '';
  const index = line.siblings.findIndex((b) => b.id === line.block.id);
  const press: Press = { ...line, plain, index };
  LINE_KEYS.some((handle) => handle(e, press));
}
