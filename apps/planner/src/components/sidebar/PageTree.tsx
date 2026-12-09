// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { DragEvent } from 'react';
import { sidebarOrder, useStore } from '../../store';
import { DropLine } from './DropLine';
import { PAGE_DRAG } from './drag';
import { FolderRow } from './FolderRow';
import { PageRow } from './PageRow';
import { useRowDrop } from './rowDrop';

/** Renders the "Pages" heading, which accepts a dropped page. */
export function PagesLabel() {
  const onDragOver = (e: DragEvent) => {
    if (e.dataTransfer.types.includes(PAGE_DRAG)) e.preventDefault();
  };
  const onDrop = (e: DragEvent) => {
    // A page dropped on the heading moves to the top of the list, out of any folder.
    const id = e.dataTransfer.getData(PAGE_DRAG);
    if (id) useStore.getState().moveSidebarItem(id, undefined, 0);
  };
  return (
    <div className="nav-label" onDragOver={onDragOver} onDrop={onDrop}>
      Pages
    </div>
  );
}

/** Renders the pages and folders in the sidebar's order. */
export function PageTree() {
  const lists = useStore((s) => s.data.lists);
  const folders = useStore((s) => s.data.folders);
  const order = useStore((s) => s.data.order);
  const { slot, dropProps } = useRowDrop(undefined, ':scope > .nav-item, :scope > .side-folder');
  const row = (id: string) => {
    const folder = folders.find((f) => f.id === id);
    if (folder)
      return <FolderRow key={id} folder={folder} pages={lists.filter((l) => l.folderId === id)} />;
    const page = lists.find((l) => l.id === id);
    return page ? <PageRow key={id} page={page} /> : null;
  };
  return (
    <div className="page-tree row-drop" {...dropProps}>
      {sidebarOrder({ lists, folders, order }).map((id) => row(id))}
      {slot && <DropLine slot={slot} left={0} />}
    </div>
  );
}
