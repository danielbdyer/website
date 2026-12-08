// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState, type DragEvent } from 'react';
import { useStore } from '../../store';
import { FOLDER_DRAG, PAGE_DRAG, rowSlot, type RowSlot } from './drag';

/** The slot a drag over this container points at, among the rows the selector finds in it. */
const slotIn = (e: DragEvent<HTMLElement>, rowSelector: string) =>
  rowSlot(
    e.currentTarget,
    [...e.currentTarget.querySelectorAll<HTMLElement>(rowSelector)],
    e.clientY,
  );

/** Drop handling for a list of sidebar rows: pages (and, at the top level, folders) land at the slot. */
export function useRowDrop(folderId: string | undefined, rowSelector: string) {
  const [slot, setSlot] = useState<RowSlot>();
  const accepts = (types: readonly string[]) =>
    types.includes(PAGE_DRAG) || (!folderId && types.includes(FOLDER_DRAG));
  const dropProps = {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!accepts(e.dataTransfer.types)) return;
      // Rows nested in a folder have a drop zone of their own.
      const zone = (e.target as HTMLElement).closest<HTMLElement>('.row-drop');
      if (zone !== e.currentTarget) {
        setSlot(undefined);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      // eslint-disable-next-line no-param-reassign -- a drop target says what it accepts by writing it on the event's dataTransfer
      e.dataTransfer.dropEffect = 'move';
      const next = slotIn(e, rowSelector);
      setSlot((prev) => (prev?.index === next?.index && prev?.top === next?.top ? prev : next));
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
      setSlot(undefined);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      const id =
        e.dataTransfer.getData(PAGE_DRAG) || (folderId ? '' : e.dataTransfer.getData(FOLDER_DRAG));
      setSlot(undefined);
      if (!id) return;
      e.preventDefault();
      e.stopPropagation();
      const at = slotIn(e, rowSelector);
      useStore.getState().moveSidebarItem(id, folderId, at?.index ?? Number.MAX_SAFE_INTEGER);
    },
  };
  return { slot, dropProps };
}
