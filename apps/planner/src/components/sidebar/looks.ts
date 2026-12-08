// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Look } from '../../types';

/** The looks the planner can wear, in the order the Look switch shows them. */
export const LOOKS: { id: Look; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'modern', label: 'Modern' },
];
