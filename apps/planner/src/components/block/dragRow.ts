// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { DragEvent, MouseEvent } from 'react';
import { clickSelect } from './actions';
import { DRAG_TYPE, dragGrab } from './drag';
import { editableItem, type Item } from './item';

/** The count of blocks being carried, under the pointer while several are dragged together. */
function dragBadge(transfer: DataTransfer, count: number) {
  const badge = document.createElement('div');
  badge.className = 'drag-badge';
  badge.textContent = `${count} items`;
  document.body.append(badge);
  transfer.setDragImage(badge, 14, 14);
  setTimeout(() => badge.remove());
}

export function startDrag(e: DragEvent<HTMLLIElement>, { loc, block, parentId, selection }: Item) {
  if (!loc) return;
  e.stopPropagation();
  // Dragging one of several selected blocks brings the whole selection along.
  const refs = selection.many ? selection.selected : undefined;
  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ loc, id: block.id, parentId, refs }));
  // eslint-disable-next-line no-param-reassign -- a drag says what it allows by writing it on the event's dataTransfer
  e.dataTransfer.effectAllowed = 'move';
  dragGrab.dx = e.clientX - e.currentTarget.getBoundingClientRect().left;
  if (refs) dragBadge(e.dataTransfer, refs.length);
}

/** A press on a row that can be grabbed anywhere. */
export function grabRow(e: MouseEvent, item: Item, grabAnywhere: boolean | undefined) {
  if (!grabAnywhere || item.readOnly) return;
  // The text keeps its caret and selection drags; everything else on the row lifts the block.
  if (
    (e.target as HTMLElement).closest(
      '.block-text, button, input, [contenteditable="true"], .tag-pop',
    )
  )
    return;
  item.hold(true);
}

/** ⇧/⌘-click on a row selects it, wherever on the row the click lands. */
export function selectRow(e: MouseEvent, item: Item) {
  const here = editableItem(item);
  if (!here || !(e.shiftKey || e.metaKey || e.ctrlKey)) return;
  const target = e.target as HTMLElement;
  // The handle has its own selection handling; a caret in this text keeps native ⇧-click.
  if (target.closest('.grip')) return;
  if (target.closest('.block-text') && document.activeElement === item.editorRef.current) return;
  e.preventDefault();
  clickSelect(here, e.shiftKey);
}
