// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'week'
  | 'list'
  | 'doc'
  | 'journal'
  | 'board'
  | 'gantt'
  | 'social'
  | 'source'
  | 'folder'
  | 'plus'
  | 'archive'
  | 'sync'
  | 'cloud'
  | 'gear'
  | 'search'
  | 'chevron'
  | 'book'
  | 'discuss'
  | 'sparkles';

/** What each icon draws, inside the shared 16px frame. */
export const GLYPHS: Record<IconName, ReactNode> = {
  sparkles: (
    <>
      <path
        d="M8 1.5a.5.5 0 0 1 .5.5c0 3 2.5 5.5 5.5 5.5a.5.5 0 0 1 0 1c-3 0-5.5 2.5-5.5 5.5a.5.5 0 0 1-1 0c0-3-2.5-5.5-5.5-5.5a.5.5 0 0 1 0-1c3 0 5.5-2.5 5.5-5.5a.5.5 0 0 1 .5-.5z"
        fill="currentColor"
        stroke="none"
      />
      <path
        d="M12 2.5a.3.3 0 0 1 .3.3c0 1 .8 1.8 1.8 1.8a.3.3 0 0 1 0 .6c-1 0-1.8.8-1.8 1.8a.3.3 0 0 1-.6 0c0-1-.8-1.8-1.8-1.8a.3.3 0 0 1 0-.6c1 0 1.8-.8 1.8-1.8a.3.3 0 0 1 .3-.3z"
        fill="currentColor"
        stroke="none"
        opacity=".8"
      />
    </>
  ),
  week: (
    <>
      <rect x="2" y="3" width="12" height="11" rx="2" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </>
  ),
  list: (
    <>
      <path d="M5.5 4h8.5M5.5 8h8.5M5.5 12h8.5" />
      <circle cx="2.5" cy="4" r=".9" fill="currentColor" stroke="none" />
      <circle cx="2.5" cy="8" r=".9" fill="currentColor" stroke="none" />
      <circle cx="2.5" cy="12" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  doc: (
    <>
      <path d="M4 1.5h5.5L13 5v9.5H4z" />
      <path d="M9.5 1.5V5H13M6.5 8.5h3M6.5 11h3" />
    </>
  ),
  source: (
    <>
      <path d="M3.5 1.5h9v13h-9z" />
      <path d="M6 4.5v7M8.5 5h2M8.5 8h2M8.5 11h2" />
    </>
  ),
  journal: (
    <>
      <path d="M3 2.5h8a2 2 0 0 1 2 2v9h-8a2 2 0 0 1-2-2z" />
      <path
        d="M5.5 2.5v11M8.5 6.2c.5-1 2-1 2.3.1.2.9-1.2 2-2.3 2.6-1.1-.6-2.5-1.7-2.3-2.6.3-1.1 1.8-1.1 2.3-.1z"
        fill="currentColor"
        stroke="none"
        opacity=".7"
      />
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
  social: (
    <>
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
      <path d="M5.3 10.7a3.8 3.8 0 0 1 0-5.4M10.7 5.3a3.8 3.8 0 0 1 0 5.4M3.2 12.8a6.8 6.8 0 0 1 0-9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" />
    </>
  ),
  folder: (
    <path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h3l2 2h5A1.5 1.5 0 0 1 14.5 6v6a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z" />
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  archive: (
    <>
      <rect x="1.5" y="2.5" width="13" height="3.5" rx="1" />
      <path d="M3 6v6.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6M6.5 9h3" />
    </>
  ),
  sync: (
    <>
      <path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5" />
      <path d="M11.5 1.8v2.9h-2.9M4.5 14.2v-2.9h2.9" />
    </>
  ),
  cloud: <path d="M5 13h6.5a3 3 0 0 0 .3-6A4.3 4.3 0 0 0 3.6 8.6 2.3 2.3 0 0 0 5 13z" />,
  gear: (
    <>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 1.6v2.1M8 12.3v2.1M1.6 8h2.1M12.3 8h2.1M3.5 3.5l1.5 1.5M11 11l1.5 1.5M12.5 3.5 11 5M5 11l-1.5 1.5" />
      <circle cx="8" cy="8" r="4.6" />
    </>
  ),
  search: (
    <>
      <circle cx="7" cy="7" r="4.3" />
      <path d="M10.3 10.3 13.5 13.5" />
    </>
  ),
  chevron: <path d="M6 3.5 10.5 8 6 12.5" />,
  discuss: (
    <>
      <path d="M2.5 3.5h7a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H6l-2.5 2v-2h-1a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z" />
      <path d="M12.5 6.5h1a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1h-.5v1.8l-2.2-1.8H8.5" />
    </>
  ),
  book: (
    <>
      <path d="M2.5 3.2A1.2 1.2 0 0 1 3.7 2H8v11.5H3.7a1.2 1.2 0 0 1-1.2-1.2z" />
      <path d="M13.5 3.2A1.2 1.2 0 0 0 12.3 2H8v11.5h4.3a1.2 1.2 0 0 0 1.2-1.2z" />
    </>
  ),
};

/** The few icons that change the shared frame: the Gantt bars draw heavier, the chevron smaller. */
export const FRAMES: Partial<Record<IconName, SVGProps<SVGSVGElement>>> = {
  gantt: { strokeWidth: 2.2 },
  chevron: { width: '12', height: '12' },
};
