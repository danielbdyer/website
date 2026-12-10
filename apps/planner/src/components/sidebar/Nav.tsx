// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import { usePanel } from '../discussion/state';
import { ArchiveNav } from './ArchiveNav';
import { Icon } from './Icon';
import { NavItem } from './NavItem';
import { NewPage } from './NewPage';
import { PagesLabel, PageTree } from './PageTree';

function SearchButton({ closeMenu }: { closeMenu: () => void }) {
  const search = () => {
    // On a phone the menu would otherwise stay open behind the palette and over the result.
    closeMenu();
    useStore.getState().setPalette(true);
  };
  return (
    <button className="nav-item quiet search-btn" onClick={search}>
      <Icon name="search" />
      <span className="nav-text">Search</span>
      <kbd className="nav-kbd" aria-hidden="true">
        ⌘K
      </kbd>
    </button>
  );
}

function DiscussionsButton({ closeMenu }: { closeMenu: () => void }) {
  const open = () => {
    closeMenu();
    usePanel.getState().open();
  };
  return (
    <button type="button" className="nav-item quiet" onClick={open}>
      <Icon name="discuss" />
      <span className="nav-text">Discussions</span>
    </button>
  );
}

export function Nav({ closeMenu }: { closeMenu: () => void }) {
  return (
    <nav className="nav">
      <NavItem view={{ name: 'week' }} dropLoc={{ kind: 'day', day: 'notes' }}>
        <Icon name="week" />
        <span className="nav-text">This Week</span>
      </NavItem>
      <SearchButton closeMenu={closeMenu} />
      <DiscussionsButton closeMenu={closeMenu} />
      <PagesLabel />
      <PageTree />
      <NewPage />
      <ArchiveNav />
    </nav>
  );
}
