// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState, type MouseEvent } from 'react';
import { useStore } from '../../store';
import { applyDefaultPageCover } from '../../unsplash';
import type { PanelKind } from './kinds';
import { usePressAway } from './pressAway';

/** The New page panel's state: its position, whether it is closing, and the kind and name to create. */
export interface NewPagePanel {
  readonly open: boolean;
  readonly closing: boolean;
  readonly top: number;
  readonly kind: PanelKind;
  readonly name: string;
  readonly setKind: (kind: PanelKind) => void;
  readonly setName: (name: string) => void;
  readonly toggle: (e: MouseEvent<HTMLButtonElement>) => void;
  readonly close: () => void;
  readonly create: () => void;
}

export function useNewPage(): NewPagePanel {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [kind, setKind] = useState<PanelKind>('doc');
  const [name, setName] = useState('');
  const [top, setTop] = useState(200);

  const show = (button: HTMLElement) => {
    const buttonTop = button.getBoundingClientRect().top;
    // Keeps the whole panel on screen; it is about 462px tall with the name field at the bottom.
    setTop(Math.max(12, Math.min(buttonTop - 8, globalThis.innerHeight - 480)));
    setKind('doc');
    setName('');
    setClosing(false);
    setOpen(true);
  };

  // Plays the exit animation, then unmounts the panel.
  const close = () => {
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 140);
  };

  const create = () => {
    const title = name.trim();
    if (!title) return;
    if (kind === 'folder') {
      useStore.getState().addFolder(title);
    } else {
      const id = useStore.getState().addList(title, kind);
      // Fire-and-forget: new pages get a themed Unsplash cover when a key is set.
      void applyDefaultPageCover(id, title);
    }
    close();
  };

  usePressAway(open, '.new-page-panel, .new-page-btn', close);

  return {
    open,
    closing,
    top,
    kind,
    name,
    setKind,
    setName,
    toggle: (e) => (open ? close() : show(e.currentTarget)),
    close,
    create,
  };
}
