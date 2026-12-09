// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Look } from '../../types';

/** The looks, in the order the Look switch shows them. */
export const LOOKS: { id: Look; label: string }[] = [
  { id: 'house', label: 'House' },
  { id: 'clean', label: 'Clean' },
  { id: 'modern', label: 'Modern' },
];

/** The look used when none is chosen: the look of Danny's site (house.css). */
export const DEFAULT_LOOK: Look = 'house';
