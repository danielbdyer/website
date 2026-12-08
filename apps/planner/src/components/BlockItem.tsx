// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
// A block, its "+ Add" line and a document's trailing line, rewritten whole into ./block: small
// files, each held to the house's bar. This entry keeps the names the views import from here.
export { AddBlock } from './block/AddBlock'
export { AddLine } from './block/AddLine'
export { BlockItem } from './block/BlockItem'
export { DocContext } from './block/context'
export { DRAG_TYPE } from './block/drag'
export { TYPE_OPTIONS } from './block/options'
/* eslint-disable react-refresh/only-export-components -- re-exports, so the views' imports keep their path: the functions live in plain modules under ./block, as Fast Refresh asks, and this entry holds no code of its own */
export { dragGrab } from './block/drag'
export { adoptType, imageBlocks, pendingImages, startImage, toBlock } from './block/pasted'
/* eslint-enable react-refresh/only-export-components */
