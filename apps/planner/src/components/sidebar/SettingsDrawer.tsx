// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import { AppearanceGroup } from './AppearanceGroup';
import { classes } from './classes';
import { ConnectionsGroup } from './ConnectionsGroup';
import type { Drawer } from './drawer';
import { DrawerLink } from './DrawerLink';
import { PreferenceGroups } from './PreferenceGroups';
import type { Panel } from './state';
import { SyncGroup } from './SyncGroup';

/** Returns when the running build was made, formatted for the reader's locale. */
const buildLabel = (): string => {
  try {
    return new Date(__BUILD__).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'unknown';
  }
};

function HelpGroup({ close }: { close: () => void }) {
  const openGuide = () => {
    // Closing the guide goes back to whatever was open; a guide opened from the guide keeps the first origin.
    const current = useStore.getState().view;
    useStore
      .getState()
      .setView({ name: 'guide', from: current.name === 'guide' ? current.from : current });
    close();
  };
  return (
    <div className="settings-group">
      <div className="panel-title">Help</div>
      <DrawerLink icon="book" text="How this works" open={openGuide} />
    </div>
  );
}

function DrawerFoot({ close }: { close: () => void }) {
  return (
    <div className="settings-group">
      <button className="ghost-btn drawer-close" onClick={close}>
        Close settings
      </button>
      <span className="settings-build" title="When the build running here was made">
        Build {buildLabel()}
      </span>
    </div>
  );
}

/** Renders the settings drawer, which the gear button opens. */
export function SettingsDrawer({
  drawer,
  showPanel,
}: {
  drawer: Drawer;
  showPanel: (panel: Panel) => void;
}) {
  return (
    <div
      className={classes('settings-drawer', drawer.closing && 'closing')}
      role="dialog"
      aria-label="Settings"
    >
      <SyncGroup />
      <HelpGroup close={drawer.close} />
      <AppearanceGroup />
      <PreferenceGroups />
      <ConnectionsGroup
        showCalendar={() => showPanel('calendar')}
        showAssistant={() => showPanel('assistant')}
      />
      <DrawerFoot close={drawer.close} />
    </div>
  );
}
