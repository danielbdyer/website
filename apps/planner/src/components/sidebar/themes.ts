// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Theme } from '../../types';

/** The themes, in the order the Theme switch shows them. */
export const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'system', label: 'Auto' },
  { id: 'dark', label: 'Dark' },
];
