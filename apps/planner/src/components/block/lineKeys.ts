// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { caretAtEnd, caretAtStart, splitAtCaret } from '../../caret';
import { isEnter } from '../../keys';
import { newBlock, useStore } from '../../store';
import { isBlankHtml } from '../../text';
import type { KeyEvent, LineKey, Press } from './keys';
import { isListType, nextTypeAfter, NO_TEXT } from './kinds';

// In a document, Enter on an empty list item steps out of the list: up a level, then to text.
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
    // At the very start: a new empty line opens above, and this one stays put with the caret.
    s.insertBlocks(loc, index, [newBlock(nextType)], parentId, false);
    return;
  }
  const { before, after } = splitAtCaret(el, true);
  if (isBlankHtml(after)) {
    s.insertAfter(loc, block.id, nextType, parentId);
    return;
  }
  // Mid-line: the text after the caret goes down to a new line of the same kind (a caption's to text).
  const tail = newBlock(block.type === 'image' ? 'text' : block.type, after);
  el.innerHTML = before;
  s.spliceAfter(loc, block.id, { text: press.withTime(before) }, [tail], parentId, {
    id: tail.id,
    at: 0,
  });
}

// ⌘↩ / Ctrl+Enter is left for the page (a social page opens the idea with it).
export const enterKey: LineKey = (e, press) => {
  if (!isEnter(e) || e.shiftKey || e.metaKey || e.ctrlKey) return false;
  e.preventDefault();
  if (press.doc && press.plain === '' && isListType(press.block.type)) leaveList(press);
  else newLine(press);
  return true;
};

// Empty: the line goes, and the caret lands at the end of the one above.
function removeEmpty(e: KeyEvent, { loc, block, parentId, siblings, index }: Press) {
  const s = useStore.getState();
  const prev = siblings[index - 1];
  if (!prev) {
    if (parentId) {
      e.preventDefault();
      s.outdentBlock(loc, block.id, parentId);
      s.setFocus(block.id);
    } else if (block.type !== 'text' && block.type !== 'h1' && block.type !== 'h2') {
      // The first line of a page is not deleted, only turned back into text.
      e.preventDefault();
      s.convertBlock(loc, block.id, 'text', parentId);
    }
    return;
  }
  e.preventDefault();
  // Under a divider: the divider goes and this line stays, so the caret has somewhere to be.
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
  // At the start of a line under a divider, anywhere: the divider goes.
  if (prev?.type === 'rule' && caretAtStart(el)) {
    e.preventDefault();
    s.deleteBlock(loc, prev.id, parentId);
    return;
  }
  if (!doc || !caretAtStart(el)) return;
  // At the start of a line in a document: a list item becomes text first, then text joins the line
  // above. Under a table or a calendar there is no line to join, so the caret stays where it is.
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

// Forward delete at the end of a line pulls the next line up onto it.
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
