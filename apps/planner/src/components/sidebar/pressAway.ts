// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useEffectEvent } from 'react';

/** While `open`, a press outside whatever the selector matches, or Escape, calls `away`. */
export function usePressAway(open: boolean, selector: string, away: () => void) {
  const onAway = useEffectEvent(away);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(selector)) onAway();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onAway();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, selector]);
}
