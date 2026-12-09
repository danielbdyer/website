// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { DragEvent } from 'react';

/** Pages dragged between sidebar folders. */
export const PAGE_DRAG = 'application/x-badumching-page';
export const FOLDER_DRAG = 'application/x-badumching-folder';

/** The index where a dragged page or folder would be dropped among sidebar rows, and the drop line's top. */
export interface RowSlot {
  index: number;
  top: number;
}

/** Starts dragging a row: stores its id under `kind` and allows only a move. */
export function startRowDrag(e: DragEvent, kind: string, id: string) {
  e.dataTransfer.setData(kind, id);
  // eslint-disable-next-line no-param-reassign -- the drag API takes the allowed effect as a property of dataTransfer
  e.dataTransfer.effectAllowed = 'move';
}

/** Returns the box a row is measured by: a folder's header, or the row itself. */
const line = (row: HTMLElement) =>
  (row.querySelector<HTMLElement>(':scope > .folder-row') ?? row).getBoundingClientRect();

/**
 * Returns the drop slot under the pointer: the number of rows whose middle is above it.
 * A folder is measured by its header, so its open contents don't count.
 */
export function rowSlot(
  container: HTMLElement,
  rows: HTMLElement[],
  y: number,
): RowSlot | undefined {
  const last = rows.at(-1);
  if (!last) return;
  const below = rows.findIndex((row) => y <= line(row).top + line(row).height / 2);
  const index = below === -1 ? rows.length : below;
  const next = rows[index];
  const edge = next ? line(next).top : last.getBoundingClientRect().bottom;
  return { index, top: edge - container.getBoundingClientRect().top - container.clientTop };
}
