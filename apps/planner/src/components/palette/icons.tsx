// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ReactNode } from 'react';
import type { EntryIcon } from '../../search';

/** The lines of each result's icon, on a 16 by 16 grid. */
const DRAWINGS: Readonly<Record<EntryIcon, ReactNode>> = {
  todo: (
    <>
      <rect x="2.5" y="2.5" width="11" height="11" rx="3" />
      <path d="M5.5 8.2 7.3 10l3.4-4" />
    </>
  ),
  text: <path d="M3 4.5h10M3 8h10M3 11.5h6" />,
  page: (
    <>
      <path d="M4 1.5h5.5L13 5v9.5H4z" />
      <path d="M9.5 1.5V5H13" />
    </>
  ),
  journal: (
    <>
      <path d="M3 2.5h8a2 2 0 0 1 2 2v9h-8a2 2 0 0 1-2-2z" />
      <path d="M5.5 2.5v11" />
    </>
  ),
  source: (
    <>
      <path d="M3.5 1.5h9v13h-9z" />
      <path d="M6 4.5v7M8.5 5h2M8.5 8h2M8.5 11h2" />
    </>
  ),
  board: (
    <>
      <rect x="1.5" y="2.5" width="3.6" height="11" rx="1" />
      <rect x="6.2" y="2.5" width="3.6" height="7.5" rx="1" />
      <rect x="10.9" y="2.5" width="3.6" height="9.5" rx="1" />
    </>
  ),
  gantt: <path d="M2 4h6.5M5.5 8h8M2.5 12h5" />,
  task: <path d="M2 4h6.5M5.5 8h8M2.5 12h5" />,
  social: (
    <>
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
      <path d="M5.3 10.7a3.8 3.8 0 0 1 0-5.4M10.7 5.3a3.8 3.8 0 0 1 0 5.4" />
    </>
  ),
  week: (
    <>
      <rect x="2" y="3" width="12" height="11" rx="2" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </>
  ),
  cmd: <path d="M6 3 3 8l3 5M10 3l3 5-3 5" />,
};

/** Gantt pages and their tasks are drawn with heavier lines. */
const STROKE_WIDTHS: Readonly<Partial<Record<EntryIcon, number>>> = { gantt: 2.2, task: 2.2 };

/** The icon for one kind of result. */
export function Icon({ name }: { readonly name: EntryIcon }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={STROKE_WIDTHS[name] ?? 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {DRAWINGS[name]}
    </svg>
  );
}
