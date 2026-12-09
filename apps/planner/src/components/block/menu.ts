// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useState } from 'react';

/** The parts of the handle menu that unfold in place. */
export type FoldName = 'goal' | 'move' | 'duration' | 'repeat';

/** The handle menu's state: whether it is open, and which row is unfolded. */
export interface TypeMenu {
  readonly open: boolean;
  readonly fold: FoldName | null;
  readonly show: () => void;
  readonly close: () => void;
  readonly toggle: () => void;
  readonly toggleFold: (fold: FoldName) => void;
}

export function useTypeMenu(): TypeMenu {
  const [open, setOpen] = useState(false);
  const [fold, setFold] = useState<FoldName | null>(null);

  // A press anywhere but the menu or a handle closes it.
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.type-menu, .grip')) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  // The menu opens folded each time.
  if (!open && fold !== null) setFold(null);

  return {
    open,
    fold,
    show: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen((o) => !o),
    toggleFold: (name) => setFold(fold === name ? null : name),
  };
}
