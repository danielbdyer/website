// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState } from 'react';
import { usePressAway } from './pressAway';

/** The settings drawer: open or not, folding away, and whether its sign-in form is unfolded. */
export interface Drawer {
  readonly open: boolean;
  readonly closing: boolean;
  readonly signIn: boolean;
  readonly setSignIn: (open: boolean) => void;
  readonly show: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
}

export function useDrawer(): Drawer {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  // Signing in happens right here in the drawer: the form unfolds under the Sign in button.
  const [signIn, setSignIn] = useState(false);

  // The drawer rises from the gear; closing plays the exit animation, then unmounts.
  const close = () => {
    if (!open || closing) return;
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
      setSignIn(false);
    }, 240);
  };
  const show = () => {
    setClosing(false);
    setOpen(true);
  };

  usePressAway(open, '.settings-drawer, .settings-btn, .modal-overlay', close);

  return { open, closing, signIn, setSignIn, show, close, toggle: () => (open ? close() : show()) };
}
