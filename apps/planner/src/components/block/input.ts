// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { splitAtCaret } from '../../caret';
import { useStore } from '../../store';
import { plainText } from '../../text';
import { becomeShape, lineOf } from './actions';
import type { Item } from './item';
import { KEEPS_SHAPE, RULE_TYPED } from './kinds';
import { goalQueryIn } from './shortcuts';

/** Handles a change to a block's text: saves it, and opens or closes the slash menu or goal picker. */
export function onLineInput(item: Item) {
  const line = lineOf(item);
  if (!line) return;
  const { el, block, loc, parentId, slash, goalPick } = line;
  const plain = el.textContent ?? '';
  if (RULE_TYPED.test(plain.trim()) && !KEEPS_SHAPE(block.type)) {
    becomeShape(line, 'rule');
    return;
  }
  if (plain.startsWith('/')) slash.show(plain.slice(1).trim().toLowerCase(), true);
  else if (slash.query !== null) slash.hide();
  // Look for a "#query" only when the selection is collapsed: a format command's input event
  // arrives with the text still selected.
  const collapsed = globalThis.getSelection()?.isCollapsed ?? true;
  const q =
    line.goals.canLink && collapsed ? goalQueryIn(plainText(splitAtCaret(el).before)) : null;
  if (q !== null) goalPick.show(q, q !== goalPick.query);
  else if (goalPick.query !== null) goalPick.hide();
  useStore.getState().updateBlock(loc, block.id, { text: line.withTime(el.innerHTML) }, parentId);
}
