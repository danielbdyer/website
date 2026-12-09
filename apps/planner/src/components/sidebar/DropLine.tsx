// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { RowSlot } from './drag';

/** Marks where a dragged page or folder will be dropped. */
export function DropLine({ slot, left }: { slot: RowSlot; left: number }) {
  return (
    <span className="drop-line" style={{ top: slot.top, left, right: 0 }} aria-hidden="true" />
  );
}
