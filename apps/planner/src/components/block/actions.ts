// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { placeCaret, splitAtCaret } from '../../caret';
import type { Goal } from '../../goals';
import { newBlock, useStore, type Loc } from '../../store';
import { isBlankHtml, textLength } from '../../text';
import type { Block, BlockType } from '../../types';
import { focusEnd } from './html';
import type { Item, EditableItem } from './item';
import type { Shape } from './kinds';

/** A block on a page whose editor is on screen: the line being typed in. */
export type Line = EditableItem & { readonly el: HTMLDivElement };

/** The line, if the block is on a page and its editor is on screen. */
export function lineOf(item: Item): Line | undefined {
  const el = item.editorRef.current;
  return item.loc && el ? { ...item, loc: item.loc, el } : undefined;
}

/** The "#query" sits just before the caret; it goes, and the caret stays where it was. */
function cutGoalQuery(el: HTMLDivElement): { html: string; caret: number } {
  const { before, after } = splitAtCaret(el);
  // The space before it goes too, unless it is the only thing keeping two words apart.
  const bare = before.replace(/#[^\s#<&]*$/, '');
  const head =
    isBlankHtml(after) || /^(?:\s|&nbsp;|<)/.test(after)
      ? bare.replace(/(?:&nbsp;|\s)+$/, '')
      : bare;
  return { html: head + after, caret: textLength(head) };
}

/** Point this item at a goal (or at none). From the picker under the text, the "#query" typed for it goes. */
export function linkGoal(item: Item, g: Goal | null, typed = false) {
  const { loc, block, parentId } = item;
  if (!loc) return;
  const el = item.editorRef.current;
  const cut = typed && el ? cutGoalQuery(el) : null;
  if (el && cut) el.innerHTML = cut.html;
  const text = el && cut ? { text: item.withTime(el.innerHTML) } : {};
  useStore.getState().updateBlock(loc, block.id, { goalId: g?.id, ...text }, parentId);
  item.goalPick.hide();
  item.menu.close();
  if (el && cut) placeCaret(el, cut.caret);
}

/**
 * This line becomes a divider or a calendar (its text, "---" or "/divider", goes), and the caret
 * moves on to a fresh line under it. Anything nested under the line follows the new block rather
 * than vanishing inside it.
 */
export function becomeShape(line: Line, type: Shape) {
  const { el, loc, block, parentId } = line;
  el.innerHTML = '';
  line.slash.hide();
  line.goalPick.hide();
  const next = newBlock('text');
  const patch: Partial<Block> = {
    type,
    text: '',
    done: undefined,
    minutes: undefined,
    children: undefined,
  };
  const focus = { id: next.id, at: 0 };
  useStore
    .getState()
    .spliceAfter(loc, block.id, patch, [...(block.children ?? []), next], parentId, focus);
}

// From the slash menu: the block is new, so drop the "/query" text.
export function applyType(line: Line, type: BlockType) {
  if (type === 'rule' || type === 'calendar') {
    becomeShape(line, type);
    return;
  }
  const { el, loc, block, parentId } = line;
  el.innerHTML = '';
  const s = useStore.getState();
  s.updateBlock(loc, block.id, { text: '' }, parentId);
  s.convertBlock(loc, block.id, type, parentId);
  line.slash.hide();
  focusEnd(el);
}

// From the handle's Move to menu: this block, or the whole selection it is part of.
export function moveTo(item: EditableItem, to: Loc, label: string) {
  const { loc, block, parentId, selection } = item;
  const refs = selection.many ? selection.selected : [{ id: block.id, loc, parentId }];
  const s = useStore.getState();
  s.moveMany(refs, to);
  s.clearSelection();
  item.menu.close();
  s.notify(refs.length === 1 ? `Moved to ${label}` : `Moved ${refs.length} items to ${label}`);
}

// From the handle's Turn into menu: keep text; apply to the whole selection.
export function turnInto(item: EditableItem, type: BlockType) {
  const { loc, block, parentId, selection } = item;
  const s = useStore.getState();
  if (selection.many) {
    s.convertMany(selection.selected, type);
    s.clearSelection();
  } else {
    s.convertBlock(loc, block.id, type, parentId);
  }
  item.menu.close();
}

/** ⇧-click selects the run up to this line; ⌘/Ctrl-click adds it to the selection or takes it out. */
export function clickSelect({ block, loc, parentId }: EditableItem, range: boolean) {
  const ref = { id: block.id, loc, parentId };
  const s = useStore.getState();
  if (range) s.selectRange(ref);
  else s.toggleSelect(ref);
}
