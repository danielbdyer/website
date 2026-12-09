// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useEffectEvent, useState } from 'react';
import { useStore, type PanelRequest } from '../../store';
import { useDrawer, type Drawer } from './drawer';

/** The settings panels that open over everything, as modals. */
export type Panel = 'calendar' | 'assistant';

/** What the sidebar has open: the phone menu, the settings drawer, and the panels. */
export interface SidebarState {
  readonly menuOpen: boolean;
  readonly setMenuOpen: (open: boolean) => void;
  readonly drawer: Drawer;
  readonly panels: Readonly<Record<Panel, boolean>>;
  readonly showPanel: (panel: Panel) => void;
  readonly hidePanel: (panel: Panel) => void;
}

const NO_PANELS: Record<Panel, boolean> = { calendar: false, assistant: false };

export function useSidebarState(): SidebarState {
  // Small viewports collapse everything but the logo behind this toggle.
  const [menuOpen, setMenuOpen] = useState(false);
  const [panels, setPanels] = useState(NO_PANELS);
  const drawer = useDrawer();
  const showPanel = (panel: Panel) => setPanels((p) => ({ ...p, [panel]: true }));
  const hidePanel = (panel: Panel) => setPanels((p) => ({ ...p, [panel]: false }));

  // When a tool requests Settings or one of its panels, open it as the gear would, then clear the request.
  const answer = useEffectEvent((request: PanelRequest) => {
    setMenuOpen(true);
    drawer.show();
    if (request === 'calendar') showPanel('calendar');
    // "sync" opens only the drawer, whose first group shows the sync status.
    if (request === 'voice') showPanel('assistant');
    useStore.getState().requestPanel();
  });
  // The request comes from outside React, so it is read from a store subscription.
  useEffect(
    () =>
      useStore.subscribe((s) => {
        if (s.panelRequest) answer(s.panelRequest);
      }),
    [],
  );

  return { menuOpen, setMenuOpen, drawer, panels, showPanel, hidePanel };
}
