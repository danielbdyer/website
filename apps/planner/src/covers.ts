// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { AppData, Block, List, Week } from './types'
import { COVER, PHOTO, blobFromDataUrl, isHeavy, slimDataUrl } from './images'
import { onServer } from './storage'

/**
 * Cover images and photos, and where they're kept. An upload lands in the document as a data URL
 * so it shows at once, online or not. A moment later each embedded picture is sent to the
 * planner's server, which keeps it under the SHA-256 of its bytes, and is replaced in the document
 * by its URL, so other devices get a link rather than a megabyte of base64 (and a picture sent
 * twice is kept once). A build with no server keeps its data URLs. Unsplash covers and the bundled
 * default are URLs already.
 */

export const isDataUrl = (s?: string): s is string => !!s && s.startsWith('data:')

/** The SHA-256 of a blob's bytes, in lowercase hex: the name the server keeps it under. */
async function sha256(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Let the browser fetch the hosted image before the page swaps to it, so nothing flashes. */
function preload(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image()
    img.addEventListener('load', () => resolve())
    img.addEventListener('error', () => resolve())
    img.src = url
  })
}

/**
 * Send an embedded cover or photo to the planner's server; resolves to its URL there. Resolves to
 * null when this build has no server; throws when the upload itself fails.
 */
export async function uploadCover(dataUrl: string): Promise<string | null> {
  const images = onServer('/images/')
  if (images === undefined) return null
  const blob = blobFromDataUrl(dataUrl)
  const url = `${images}${await sha256(blob)}`
  const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob })
  if (!res.ok) throw new Error(`Cover upload failed: ${res.status} ${res.statusText}`)
  await preload(url)
  return url
}

/** A block and every block nested under it. */
const withChildren = (b: Block): Block[] => [b, ...(b.children?.length ? b.children.flatMap(withChildren) : [])]

/** Every run of blocks in a week, a day at a time. */
const weekRuns = (w: Week): Block[][] => Object.values(w.days)

/** Every run of blocks on a page, whatever kind of page it is. */
const pageRuns = (l: List): Block[][] => [
  l.items,
  ...(l.entries ?? []).map((e) => e.blocks),
  ...(l.template ? [l.template] : []),
  ...(l.columns ?? []).map((c) => c.blocks),
  ...Object.values(l.schedule ?? {}),
]

/** Every block in the document, wherever it lives, children included. */
const blocksOf = (data: AppData): Block[] =>
  [...weekRuns(data.week), ...data.archive.flatMap(weekRuns), ...data.lists.flatMap(pageRuns)].flatMap((bs) =>
    bs.flatMap(withChildren),
  )

/** The pictures a document holds: its covers (the planner's and each page's) and the photos in its blocks. */
function picturesOf(data: AppData): { covers: string[]; photos: string[] } {
  return {
    covers: [data.settings.cover, ...data.lists.map((l) => l.cover)].flatMap((c) => (c ? [c] : [])),
    photos: blocksOf(data).flatMap((b) => (b.src ? [b.src] : [])),
  }
}

/** True when any embedded cover or photo is heavier than its profile allows. */
export function hasHeavyImages(data: AppData): boolean {
  const { covers, photos } = picturesOf(data)
  return covers.some((c) => isHeavy(c, COVER)) || photos.some((p) => isHeavy(p, PHOTO))
}

/** True when any cover or photo still lives in the document as a data URL. */
export function hasEmbeddedImages(data: AppData): boolean {
  const { covers, photos } = picturesOf(data)
  return covers.some(isDataUrl) || photos.some(isDataUrl)
}

/** Which picture becomes which: covers and photos apart, since each has its own size budget. */
interface Swaps {
  covers: ReadonlyMap<string, string>
  photos: ReadonlyMap<string, string>
}

const swapper = (swaps: ReadonlyMap<string, string>) => (v: string | undefined) => (v === undefined ? v : (swaps.get(v) ?? v))

/** The blocks with their photos swapped, keeping each block (and the run) that didn't change. */
function swapBlocks(bs: Block[], swap: (src: string | undefined) => string | undefined): Block[] {
  const out = bs.map((b) => {
    const src = swap(b.src)
    const children = b.children?.length ? swapBlocks(b.children, swap) : b.children
    if (src === b.src && children === b.children) return b
    return { ...b, ...(src !== b.src ? { src } : {}), ...(children !== b.children ? { children } : {}) }
  })
  return out.every((b, i) => b === bs[i]) ? bs : out
}

const mapWeek = (w: Week, f: (bs: Block[]) => Block[]): Week => ({
  ...w,
  days: Object.fromEntries(Object.entries(w.days).map(([k, bs]) => [k, f(bs)])) as Week['days'],
})

const mapPage = (l: List, f: (bs: Block[]) => Block[]): List => ({
  ...l,
  items: f(l.items),
  ...(l.entries ? { entries: l.entries.map((e) => ({ ...e, blocks: f(e.blocks) })) } : {}),
  ...(l.template ? { template: f(l.template) } : {}),
  ...(l.columns ? { columns: l.columns.map((c) => ({ ...c, blocks: f(c.blocks) })) } : {}),
  ...(l.schedule ? { schedule: Object.fromEntries(Object.entries(l.schedule).map(([d, bs]) => [d, f(bs)])) } : {}),
})

/**
 * The document with its pictures swapped as `swaps` says, freshly stamped; the same document when
 * none of the pictures it holds has a swap.
 */
function withSwaps(data: AppData, swaps: Swaps): AppData {
  const held = picturesOf(data)
  if (!held.covers.some((c) => swaps.covers.has(c)) && !held.photos.some((p) => swaps.photos.has(p))) return data
  const cover = swapper(swaps.covers)
  const photos = (bs: Block[]) => swapBlocks(bs, swapper(swaps.photos))
  const settingsCover = cover(data.settings.cover)
  return {
    ...data,
    settings: settingsCover === data.settings.cover ? data.settings : { ...data.settings, cover: settingsCover },
    week: mapWeek(data.week, photos),
    archive: data.archive.map((w) => mapWeek(w, photos)),
    lists: data.lists.map((l) => {
      const page = mapPage(l, photos)
      const to = cover(l.cover)
      return to === l.cover ? page : { ...page, cover: to }
    }),
    updatedAt: Date.now(),
  }
}

/**
 * Each distinct picture worked on in turn, one at a time, so a phone is never asked to decode or
 * send many photos at once. Resolves to the pictures that came out different, and what they became.
 */
const workOn = (pictures: string[], work: (picture: string) => Promise<string | null>): Promise<Map<string, string>> =>
  [...new Set(pictures)].reduce(async (done, was) => {
    const swaps = await done
    const now = await work(was)
    return now && now !== was ? new Map([...swaps, [was, now]]) : swaps
  }, Promise.resolve(new Map<string, string>()))

/**
 * The picture changes between `before` and `after` (covers and photos slimmed or hosted), made to
 * `onto`: a newer document that was edited while those pictures were being worked on. Only a
 * picture that is still the one the work started from is swapped, so nothing typed, added, removed
 * or replaced in the meantime is touched. Resolves to `onto` itself when nothing carries over.
 */
export function carryImages(before: AppData, after: AppData, onto: AppData): AppData {
  const afterCovers = new Map(after.lists.map((l) => [l.id, l.cover]))
  const afterSrc = new Map(blocksOf(after).flatMap((b) => (b.src ? [[b.id, b.src] as const] : [])))
  const pairs: [string | undefined, string | undefined][] = [
    [before.settings.cover, after.settings.cover],
    ...before.lists.map((l): [string | undefined, string | undefined] => [l.cover, afterCovers.get(l.id)]),
    ...blocksOf(before).map((b): [string | undefined, string | undefined] => [b.src, afterSrc.get(b.id)]),
  ]
  const swaps = new Map(pairs.flatMap(([was, now]) => (was && now && was !== now ? [[was, now] as const] : [])))
  return withSwaps(onto, { covers: swaps, photos: swaps })
}

/**
 * Every embedded cover and photo brought within its size budget: pictures that came in before
 * there was one, or were pasted in whole. Resolves to the changed document (freshly stamped), or
 * null when everything already fit.
 */
export async function slimEmbedded(data: AppData): Promise<AppData | null> {
  if (!hasHeavyImages(data)) return null
  const { covers, photos } = picturesOf(data)
  const next = withSwaps(data, {
    covers: await workOn(covers.filter((c) => isHeavy(c, COVER)), (c) => slimDataUrl(c, COVER)),
    photos: await workOn(photos.filter((p) => isHeavy(p, PHOTO)), (p) => slimDataUrl(p, PHOTO)),
  })
  return next === data ? null : next
}

/**
 * Replace every embedded cover and page photo in a document with a hosted one. Resolves to the
 * changed document (freshly stamped), or null when there was nothing to move or no server to move it to.
 */
export async function migrateCovers(data: AppData): Promise<AppData | null> {
  const { covers, photos } = picturesOf(data)
  // A picture is kept under its bytes, so a cover that is also a photo goes up once.
  const hosted = await workOn([...covers, ...photos].filter(isDataUrl), uploadCover)
  const next = withSwaps(data, { covers: hosted, photos: hosted })
  return next === data ? null : next
}
