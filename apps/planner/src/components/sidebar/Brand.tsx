// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { BrandMark } from './BrandMark';

/** Renders the mark and, on a small screen, the button that opens the menu. */
export function Brand({ menuOpen, toggle }: { menuOpen: boolean; toggle: () => void }) {
  return (
    <div className="brand">
      <BrandMark />
      <button
        className="menu-toggle"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        onClick={toggle}
      >
        <svg
          viewBox="0 0 20 20"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path className="bar-1" d="M3 6h14" />
          <path className="bar-2" d="M3 10h14" />
          <path className="bar-3" d="M3 14h14" />
        </svg>
      </button>
    </div>
  );
}
