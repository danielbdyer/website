// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
// The sidebar, rewritten whole into ./sidebar: small files, each held to the house's bar. This
// entry keeps the names the app imports from here.
export { Sidebar } from './sidebar/Sidebar'
/* eslint-disable react-refresh/only-export-components -- re-exports, so the app's imports keep their path: the accents live in a plain module under ./sidebar, as Fast Refresh asks, and this entry holds no code of its own */
export { ACCENTS, isHexColor } from './sidebar/accents'
/* eslint-enable react-refresh/only-export-components */
