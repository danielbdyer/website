// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { FRAMES, GLYPHS, type IconName } from './glyphs';

/** 16px stroke icons for the nav; all share one line weight so they read as a set. */
export function Icon({ name, className = 'nav-icon' }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...FRAMES[name]}
    >
      {GLYPHS[name]}
    </svg>
  );
}
