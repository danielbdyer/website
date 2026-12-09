// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { KeyboardEvent, MouseEvent } from 'react';
import { useStore } from '../../store';
import { clickSelect } from './actions';
import type { EditableItem } from './item';

/** The handle: a click opens the menu, a drag moves the block, ⇧/⌘-click selects it. */
export function Grip({ item }: { item: EditableItem }) {
  const { menu, selection, hold } = item;
  const openMenu = () => {
    if (!selection.isSelected && selection.selected.length > 0)
      useStore.getState().clearSelection();
    menu.toggle();
  };
  const onClick = (e: MouseEvent) => {
    e.stopPropagation();
    if (e.shiftKey || e.metaKey || e.ctrlKey) clickSelect(item, e.shiftKey);
    else openMenu();
  };
  // Enter or Space on the focused handle opens the menu, as a click does.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    openMenu();
  };
  return (
    <span
      className="grip"
      role="button"
      tabIndex={0}
      aria-expanded={menu.open}
      title="Click to turn into · drag to move or reorder · ⌥↑↓ to nudge · ⇧click to select"
      onMouseDown={() => hold(true)}
      onMouseUp={() => hold(false)}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      ⋮⋮
    </span>
  );
}
