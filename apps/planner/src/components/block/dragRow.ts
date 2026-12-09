// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { DragEvent, MouseEvent } from 'react';
import { clickSelect } from './actions';
import { DRAG_TYPE, dragGrab } from './drag';
import { editableItem, type Item } from './item';

/** Shows the number of dragged blocks under the pointer when several are dragged together. */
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
  // eslint-disable-next-line no-param-reassign -- the drag API reads effectAllowed from the event's dataTransfer
  e.dataTransfer.effectAllowed = 'move';
  dragGrab.dx = e.clientX - e.currentTarget.getBoundingClientRect().left;
  if (refs) dragBadge(e.dataTransfer, refs.length);
}

/** Holds the row for dragging on a press outside its text and controls, when `grabAnywhere` is set. */
export function grabRow(e: MouseEvent, item: Item, grabAnywhere: boolean | undefined) {
  if (!grabAnywhere || item.readOnly) return;
  // A press on the text or a control keeps its normal behaviour; anywhere else starts a drag.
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
  // The handle handles its own selection; in focused text, ⇧-click keeps its native behaviour.
  if (target.closest('.grip')) return;
  if (target.closest('.block-text') && document.activeElement === item.editorRef.current) return;
  e.preventDefault();
  clickSelect(here, e.shiftKey);
}
