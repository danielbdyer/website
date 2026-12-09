// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
const svg = { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export const IconOpen = () => (
  <svg {...svg} width="12" height="12" aria-hidden="true">
    <path d="M9.5 2.5h4v4M13.5 2.5 8.5 7.5M6.5 13.5h-4v-4M2.5 13.5l5-5" />
  </svg>
)
export const IconCheck = () => (
  <svg {...svg} strokeWidth={1.8} width="12" height="12" aria-hidden="true">
    <path d="M3 8.5l3 3 7-7" />
  </svg>
)
export const IconAgain = () => (
  <svg {...svg} width="12" height="12" aria-hidden="true">
    <path d="M13 8a5 5 0 1 1-1.6-3.7M13 3v3.3h-3.3" />
  </svg>
)
export const IconDay = () => (
  <svg {...svg} width="10" height="10" aria-hidden="true">
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
    <path d="M2.5 7h11" />
  </svg>
)
export const IconChevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg {...svg} width="12" height="12" aria-hidden="true">
    <path d={dir === 'left' ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'} />
  </svg>
)
