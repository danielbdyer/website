// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ReactNode } from 'react';
import { useStore, type Loc, type View } from '../../store';
import { useTodoDrop } from '../TodoSection';
import { classes } from './classes';
import { PAGE_DRAG, startRowDrag } from './drag';
import { sameView } from './pages';

/** A nav row; `dropLoc` accepts todo drops, `pageId` makes the row draggable into folders. */
export function NavItem({
  view,
  dropLoc,
  pageId,
  children,
}: {
  view: View;
  dropLoc?: Loc;
  pageId?: string;
  children: ReactNode;
}) {
  const current = useStore((s) => s.view);
  const { over, dropProps } = useTodoDrop(dropLoc);
  const className = classes('nav-item', sameView(current, view) && 'active', over && 'drag-over');
  return (
    <button
      className={className}
      onClick={() => useStore.getState().setView(view)}
      draggable={!!pageId}
      onDragStart={pageId ? (e) => startRowDrag(e, PAGE_DRAG, pageId) : undefined}
      {...dropProps}
    >
      {children}
    </button>
  );
}
