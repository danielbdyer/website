// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ReactNode } from 'react';

/** A row of the handle menu that unfolds its options in place, so the menu stays short until one is wanted. */
export function Fold({
  label,
  current,
  open,
  onToggle,
  children,
}: {
  label: string;
  /** What is set now, shown while folded. */
  current?: string | undefined;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <button
        className={'menu-fold' + (open ? ' open' : '')}
        aria-expanded={open}
        onClick={onToggle}
      >
        <span>{label}</span>
        {current && !open && <span className="menu-current">{current}</span>}
        <svg className="menu-chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path
            d="M3.5 2l3 3-3 3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && <div className="menu-fold-body">{children}</div>}
    </>
  );
}
