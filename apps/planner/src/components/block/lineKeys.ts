// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { caretAtEnd, caretAtStart, splitAtCaret } from '../../caret';
import { isEnter } from '../../keys';
import { newBlock, useStore } from '../../store';
import { isBlankHtml } from '../../text';
import type { KeyEvent, LineKey, Press } from './keys';
import { isListType, nextTypeAfter, NO_TEXT } from './kinds';

// In a document, Enter on an empty list item leaves the list: it outdents, or at the top level becomes text.
function leaveList({ loc, block, parentId }: Press) {
  const s = useStore.getState();
  if (parentId) {
    s.outdentBlock(loc, block.id, parentId);
    s.setFocus(block.id);
  } else {
    s.convertBlock(loc, block.id, 'text', parentId);
  }
}

function newLine(press: Press) {
  const { el, loc, block, parentId, plain, index } = press;
  const s = useStore.getState();
  const nextType = nextTypeAfter(block.type);
  if (plain !== '' && caretAtStart(el)) {
    // At the very start: insert an empty block above, and keep the caret in this one.
    s.insertBlocks(loc, index, [newBlock(nextType)], parentId, false);
    return;
  }
  const { before, after } = splitAtCaret(el, true);
  if (isBlankHtml(after)) {
    s.insertAfter(loc, block.id, nextType, parentId);
    return;
  }
  // Mid-text: move the text after the caret to a new block of the same type (text, for a caption).
  const tail = newBlock(block.type === 'image' ? 'text' : block.type, after);
  el.innerHTML = before;
  s.spliceAfter(loc, block.id, { text: press.withTime(before) }, [tail], parentId, {
    id: tail.id,
    at: 0,
  });
}

// ⌘↩ / Ctrl+Enter is left to the page (a social page uses it to open the idea).
export const enterKey: LineKey = (e, press) => {
  if (!isEnter(e) || e.shiftKey || e.metaKey || e.ctrlKey) return false;
  e.preventDefault();
  if (press.doc && press.plain === '' && isListType(press.block.type)) leaveList(press);
  else newLine(press);
  return true;
};

// Empty block: delete it and put the caret at the end of the block above.
function removeEmpty(e: KeyEvent, { loc, block, parentId, siblings, index }: Press) {
  const s = useStore.getState();
  const prev = siblings[index - 1];
  if (!prev) {
    if (parentId) {
      e.preventDefault();
      s.outdentBlock(loc, block.id, parentId);
      s.setFocus(block.id);
    } else if (block.type !== 'text' && block.type !== 'h1' && block.type !== 'h2') {
      // The first block of a page is not deleted, only turned back into text.
      e.preventDefault();
      s.convertBlock(loc, block.id, 'text', parentId);
    }
    return;
  }
  e.preventDefault();
  // Under a divider: delete the divider and keep this block, so the caret stays in it.
  if (prev.type === 'rule') {
    s.deleteBlock(loc, prev.id, parentId);
    return;
  }
  s.deleteBlock(loc, block.id, parentId);
  s.setFocus(prev.id);
}

function backspaceAtStart(e: KeyEvent, { el, loc, block, parentId, siblings, index, doc }: Press) {
  const s = useStore.getState();
  const prev = siblings[index - 1];
  // At the start of a block under a divider, on any page: delete the divider.
  if (prev?.type === 'rule' && caretAtStart(el)) {
    e.preventDefault();
    s.deleteBlock(loc, prev.id, parentId);
    return;
  }
  if (!doc || !caretAtStart(el)) return;
  // At the start of a block in a document: a list item first becomes text, then text merges into the
  // block above. A table or calendar above has no text to merge into, so nothing happens.
  e.preventDefault();
  if (block.type !== 'text') {
    s.convertBlock(loc, block.id, 'text', parentId);
    s.setFocus(block.id, 0);
  } else if (prev) {
    if (!NO_TEXT(prev.type)) s.mergeBlocks(loc, block.id, parentId);
  } else if (parentId) {
    s.outdentBlock(loc, block.id, parentId);
    s.setFocus(block.id, 0);
  }
}

export const backspaceKey: LineKey = (e, press) => {
  if (e.key !== 'Backspace' || e.metaKey || e.altKey || e.ctrlKey) return false;
  if (press.plain === '') removeEmpty(e, press);
  else backspaceAtStart(e, press);
  return true;
};

// Forward delete at the end of a block merges the next block into it.
export const deleteKey: LineKey = (e, { el, doc, loc, parentId, siblings, index }) => {
  if (e.key !== 'Delete' || !doc || e.metaKey || e.altKey || e.ctrlKey || !caretAtEnd(el))
    return false;
  const next = siblings[index + 1];
  if (!next || (next.children?.length ?? 0) > 0) return true;
  e.preventDefault();
  const s = useStore.getState();
  if (next.type === 'rule') s.deleteBlock(loc, next.id, parentId);
  else if (!NO_TEXT(next.type) && next.type !== 'image') s.mergeBlocks(loc, next.id, parentId);
  return true;
};
