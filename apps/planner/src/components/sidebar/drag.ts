// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { DragEvent } from 'react';

/** Pages dragged between sidebar folders. */
export const PAGE_DRAG = 'application/x-badumching-page';
export const FOLDER_DRAG = 'application/x-badumching-folder';

/** Where a dragged page or folder would land among a list of sidebar rows, and the line to draw. */
export interface RowSlot {
  index: number;
  top: number;
}

/** A row picked up: what it is, under its kind, and that it moves. */
export function startRowDrag(e: DragEvent, kind: string, id: string) {
  e.dataTransfer.setData(kind, id);
  // eslint-disable-next-line no-param-reassign -- a drag says what it allows by writing it on the event's dataTransfer
  e.dataTransfer.effectAllowed = 'move';
}

/** The line a row is measured by: a folder's header, or the row itself. */
const line = (row: HTMLElement) =>
  (row.querySelector<HTMLElement>(':scope > .folder-row') ?? row).getBoundingClientRect();

/**
 * The slot under the pointer among a container's rows: how many rows have their middle above it.
 * A folder counts by its header line, so its open contents don't stretch it.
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
