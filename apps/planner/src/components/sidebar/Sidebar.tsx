// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { MouseEvent } from 'react';
import { AccountSettings } from '../AccountSettings';
import { AssistantSettings } from '../AssistantSettings';
import { CalendarSettings } from '../CalendarSettings';
import { Brand } from './Brand';
import { classes } from './classes';
import { Icon } from './Icon';
import { Nav } from './Nav';
import { SettingsDrawer } from './SettingsDrawer';
import { useSidebarState, type SidebarState } from './state';

function SettingsButton({ sidebar: { drawer } }: { sidebar: SidebarState }) {
  return (
    <button
      className={classes('nav-item quiet settings-btn', drawer.open && !drawer.closing && 'open')}
      aria-expanded={drawer.open}
      onClick={drawer.toggle}
    >
      <Icon name="gear" />
      <span className="nav-text">Settings</span>
    </button>
  );
}

/** Everything under the mark, which a small screen folds away behind the menu button. */
function SidebarMenu({ sidebar }: { sidebar: SidebarState }) {
  const closeMenu = () => sidebar.setMenuOpen(false);
  const onClick = (e: MouseEvent) => {
    // Choosing a page closes the menu; folders, "New page" and settings keep it open.
    const item = (e.target as HTMLElement).closest('.nav-item');
    if (item && !item.classList.contains('folder') && !item.classList.contains('quiet'))
      closeMenu();
  };
  return (
    // role="presentation": the menu only hears clicks bubbling up from its rows, each its own control.
    <div className="sidebar-menu" role="presentation" onClick={onClick}>
      <div className="sidebar-menu-inner">
        <Nav closeMenu={closeMenu} />
        <footer className="sidebar-foot">
          <SettingsButton sidebar={sidebar} />
        </footer>
        {sidebar.drawer.open && (
          <SettingsDrawer drawer={sidebar.drawer} showPanel={sidebar.showPanel} />
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const sidebar = useSidebarState();
  const { menuOpen, setMenuOpen, panels, hidePanel } = sidebar;
  return (
    <aside className={classes('sidebar', menuOpen && 'open')}>
      <Brand menuOpen={menuOpen} toggle={() => setMenuOpen(!menuOpen)} />
      <SidebarMenu sidebar={sidebar} />
      {panels.calendar && <CalendarSettings onClose={() => hidePanel('calendar')} />}
      {panels.account && <AccountSettings onClose={() => hidePanel('account')} />}
      {panels.assistant && <AssistantSettings onClose={() => hidePanel('assistant')} />}
    </aside>
  );
}
