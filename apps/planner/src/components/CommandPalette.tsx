// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../store';
import { PaletteBox } from './palette/PaletteBox';

/**
 * ⌘K: one box that finds anything in the planner (this week, pages, journal entries, past weeks) and
 * runs a few commands. Type, arrow, Enter.
 */
export function CommandPalette() {
  const open = useStore((state) => state.palette);
  return open ? <PaletteBox /> : null;
}
