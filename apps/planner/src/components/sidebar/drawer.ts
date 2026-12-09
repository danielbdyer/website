// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState } from 'react';
import { usePressAway } from './pressAway';

/** The settings drawer's state: whether it is open or closing, and functions to show and close it. */
export interface Drawer {
  readonly open: boolean;
  readonly closing: boolean;
  readonly show: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
}

export function useDrawer(): Drawer {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  // Closing plays the exit animation, then unmounts the drawer.
  const close = () => {
    if (!open || closing) return;
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 240);
  };
  const show = () => {
    setClosing(false);
    setOpen(true);
  };

  usePressAway(open, '.settings-drawer, .settings-btn, .modal-overlay', close);

  return { open, closing, show, close, toggle: () => (open ? close() : show()) };
}
