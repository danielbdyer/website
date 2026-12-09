// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { isEnter } from '../../keys';
import { useStore } from '../../store';
import type { Folder, List } from '../../types';
import { Caret } from './Caret';
import { classes } from './classes';
import { DropLine } from './DropLine';
import { FOLDER_DRAG, PAGE_DRAG, startRowDrag } from './drag';
import { Icon } from './Icon';
import { PageRow } from './PageRow';
import { useRowDrop } from './rowDrop';

interface FolderProps {
  folder: Folder;
  pages: List[];
}

/** Renders the folder's name or, while renaming, an input that renames the folder as the person types. */
function FolderName({
  folder,
  renaming,
  done,
}: {
  folder: Folder;
  renaming: boolean;
  done: () => void;
}) {
  if (!renaming)
    return (
      <span className="nav-text" title="Double-click to rename">
        {folder.name}
      </span>
    );
  return (
    <input
      className="nav-input inline"
      // eslint-disable-next-line jsx-a11y/no-autofocus -- the field appears because the person asked to rename, and they rename by typing into it
      autoFocus
      value={folder.name}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => useStore.getState().renameFolder(folder.id, e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (isEnter(e) || e.key === 'Escape') done();
      }}
    />
  );
}

function FolderRemove({ folder, pages }: FolderProps) {
  const remove = (e: MouseEvent) => {
    e.stopPropagation();
    if (
      pages.length === 0 ||
      confirm(
        `Delete folder “${folder.name}”? Its ${pages.length} pages will move out of the folder.`,
      )
    ) {
      useStore.getState().deleteFolder(folder.id);
    }
  };
  return (
    <button className="remove folder-remove" aria-label="Delete folder" onClick={remove}>
      ×
    </button>
  );
}

interface HeaderProps extends FolderProps {
  open: boolean;
  setOpen: (open: boolean) => void;
}

/** Renders the folder's row. Click opens or closes it, double-click renames it, a dropped page moves in. */
function FolderHeader({ folder, pages, open, setOpen }: HeaderProps) {
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);
  const toggle = () => {
    if (!renaming) setOpen(!open);
  };
  // Enter or Space on the focused row opens or closes it, as a click does; keys typed in the name field stay there.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || (!isEnter(e) && e.key !== ' ')) return;
    e.preventDefault();
    toggle();
  };
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(PAGE_DRAG)) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(true);
  };
  const onDrop = (e: DragEvent) => {
    setOver(false);
    const id = e.dataTransfer.getData(PAGE_DRAG);
    if (!id) return;
    e.preventDefault();
    e.stopPropagation();
    useStore.getState().movePageToFolder(id, folder.id);
    setOpen(true);
  };
  return (
    <div
      className={classes('nav-item folder-row', over && 'drag-over')}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      draggable={!renaming}
      onDragStart={(e) => startRowDrag(e, FOLDER_DRAG, folder.id)}
      onClick={toggle}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setRenaming(true)}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <Caret open={open} />
      <Icon name="folder" />
      <FolderName folder={folder} renaming={renaming} done={() => setRenaming(false)} />
      <FolderRemove folder={folder} pages={pages} />
    </div>
  );
}

/** Renders an open folder's pages, which accept pages dropped between them. */
function FolderItems({ folder, pages }: FolderProps) {
  const { slot, dropProps } = useRowDrop(folder.id, ':scope > .nav-item');
  return (
    <div className="folder-items row-drop" {...dropProps}>
      {pages.length === 0 && <div className="folder-empty">Drag pages here</div>}
      {pages.map((l) => (
        <PageRow key={l.id} page={l} />
      ))}
      {slot && <DropLine slot={slot} left={6} />}
    </div>
  );
}

export function FolderRow({ folder, pages }: FolderProps) {
  const [open, setOpen] = useState(true);
  return (
    <div className="side-folder">
      <FolderHeader folder={folder} pages={pages} open={open} setOpen={setOpen} />
      {open && <FolderItems folder={folder} pages={pages} />}
    </div>
  );
}
