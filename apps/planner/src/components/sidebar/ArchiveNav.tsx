// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState } from 'react';
import { useStore } from '../../store';
import { formatWeekShort } from '../../week';
import { Caret } from './Caret';
import { NavItem } from './NavItem';

/** Lists the archived weeks under one row that opens and closes. */
export function ArchiveNav() {
  const archive = useStore((s) => s.data.archive);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="nav-item folder" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Caret open={open} />
        <span className="nav-text">Weekly Archive</span>
        {archive.length > 0 && <span className="nav-count">{archive.length}</span>}
      </button>
      {open && (
        <div className="folder-items">
          {archive.length === 0 && <div className="folder-empty">Nothing archived yet</div>}
          {archive.map((w) => (
            <NavItem key={w.id} view={{ name: 'archive', weekId: w.id }}>
              <span className="nav-text">Week of {formatWeekShort(w.start)}</span>
            </NavItem>
          ))}
        </div>
      )}
    </>
  );
}
