// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { AppData, Block, Week } from './types'
import { DAY_KEYS } from './types'

/**
 * Three-way merge of two planner documents that diverged from a common base: the copy this
 * device last synced (`base`), what this device has now (`local`), and what another device
 * saved since (`remote`).
 *
 * Each block is merged as one item with a location, so a to-do moved from Tuesday to
 * Wednesday on the phone and ticked off on the laptop ends up on Wednesday, done. Additions on
 * either side are kept; a block deleted on one side stays deleted unless the other side
 * changed it meanwhile (an edit wins over a delete). When both sides changed the
 * same field of the same thing, the newer document wins that field.
 *
 * Without a base (the first sync after this merge shipped) nothing counts as deleted: both
 * sides are kept in full, so at worst something removed on one device comes back once.
 */

type Rec = Record<string, unknown>

const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const isIdArray = (v: unknown): v is Rec[] =>
  Array.isArray(v) && v.every((e) => isRecord(e) && typeof e.id === 'string')
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((e) => typeof e === 'string')

/** Structural equality where a missing key and an `undefined` value are the same thing. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const other = b as unknown[]
    return a.length === other.length && a.every((v, i) => deepEqual(v, other[i]))
  }
  const ao = a as Rec
  const bo = b as Rec
  const ak = Object.keys(ao).filter((k) => ao[k] !== undefined)
  const bk = Object.keys(bo).filter((k) => bo[k] !== undefined)
  return ak.length === bk.length && ak.every((k) => deepEqual(ao[k], bo[k]))
}

/* ---------- generic values ---------- */

/**
 * Merges an item present on one or both sides. It is kept when added or changed on a side, and
 * dropped when the other side deleted it and this side left it alone.
 */
function mergeItem<T>(
  b: T | undefined,
  l: T | undefined,
  r: T | undefined,
  both: (b: T | undefined, l: T, r: T) => T,
): T | undefined {
  if (l !== undefined && r !== undefined) return both(b, l, r)
  if (l !== undefined) return b === undefined || !deepEqual(l, b) ? l : undefined
  if (r !== undefined) return b === undefined || !deepEqual(r, b) ? r : undefined
  return undefined
}

/** Which side's order comes first: the side that reordered, or the newer document when both did. */
function leadingOrder(
  lSeq: string[],
  rSeq: string[],
  lChanged: boolean,
  rChanged: boolean,
  localWins: boolean,
): [string[], string[]] {
  if (lChanged && !rChanged) return [lSeq, rSeq]
  if (rChanged && !lChanged) return [rSeq, lSeq]
  return localWins ? [lSeq, rSeq] : [rSeq, lSeq]
}

/**
 * Merges the order of a list. The side that reordered it comes first (the newer document when
 * both did), and an id only the other side has is inserted after its nearest earlier neighbour.
 */
function mergeOrder(
  b: string[] | undefined,
  l: string[],
  r: string[],
  keep: Set<string>,
  localWins: boolean,
): string[] {
  const bSeq = (b ?? []).filter((id) => keep.has(id))
  const lSeq = l.filter((id) => keep.has(id))
  const rSeq = r.filter((id) => keep.has(id))
  const lChanged = !b || !deepEqual(lSeq, bSeq)
  const rChanged = !b || !deepEqual(rSeq, bSeq)
  const [lead, follow] = leadingOrder(lSeq, rSeq, lChanged, rChanged, localWins)
  const out = follow.reduce<string[]>((acc, id, i) => {
    if (acc.includes(id)) return acc
    const before = follow.slice(0, i).findLast((prev) => acc.includes(prev))
    const at = before === undefined ? 0 : acc.indexOf(before) + 1
    return [...acc.slice(0, at), id, ...acc.slice(at)]
  }, [...new Set(lead)])
  const present = new Set(out)
  return [...out, ...[...keep].filter((id) => !present.has(id))]
}

function mergeIdArray(b: Rec[] | undefined, l: Rec[], r: Rec[], localWins: boolean): Rec[] {
  const byId = (xs: Rec[] | undefined) => new Map((xs ?? []).map((x) => [x.id as string, x]))
  const bm = byId(b)
  const lm = byId(l)
  const rm = byId(r)
  const items = new Map<string, Rec>()
  for (const id of new Set([...lm.keys(), ...rm.keys()])) {
    const kept = mergeItem(bm.get(id), lm.get(id), rm.get(id), (bb, ll, rr) => mergeObject(bb, ll, rr, localWins))
    if (kept) items.set(id, kept)
  }
  const ids = (xs: Rec[]) => xs.map((x) => x.id as string)
  return mergeOrder(b && ids(b), ids(l), ids(r), new Set(items.keys()), localWins).map((id) => items.get(id)!)
}

function mergeValue(b: unknown, l: unknown, r: unknown, localWins: boolean, key?: string): unknown {
  if (deepEqual(l, r)) return l
  if (deepEqual(l, b)) return r
  if (deepEqual(r, b)) return l
  // Both sides changed it.
  if (isIdArray(l) && isIdArray(r)) return mergeIdArray(isIdArray(b) ? b : undefined, l, r, localWins)
  if (isRecord(l) && isRecord(r)) return mergeObject(isRecord(b) ? b : undefined, l, r, localWins)
  if ((key === 'order' || key === 'dependsOn') && isStringArray(l) && isStringArray(r)) {
    return mergeOrder(isStringArray(b) ? b : undefined, l, r, new Set([...l, ...r]), localWins)
  }
  return localWins ? l : r
}

function mergeObject(b: Rec | undefined, l: Rec, r: Rec, localWins: boolean): Rec {
  const out: Rec = {}
  for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
    const v = mergeValue(b?.[k], l[k], r[k], localWins, k)
    if (v !== undefined) out[k] = v
  }
  return out
}

/* ---------- blocks ---------- */

/** A block without its children, with its container and, when nested, its parent. */
interface PlacedBlock {
  block: Block
  loc: string
  parent?: string
}

interface BlockIndex {
  blocks: Map<string, PlacedBlock>
  /** Sibling order per slot (a container's top level, or one block's children). */
  order: Map<string, string[]>
}

const slot = (loc: string, parent?: string) => `${loc}#${parent ?? ''}`
const dayLoc = (prefix: string, day: string) => `${prefix}|${day}`
const listLoc = (id: string) => `list:${id}`
const entryLoc = (listId: string, entryId: string) => `entry:${listId}:${entryId}`
const templateLoc = (listId: string) => `template:${listId}`
const columnLoc = (listId: string, columnId: string) => `column:${listId}:${columnId}`
const schedulePrefix = (listId: string) => `schedule:${listId}:`

const samePlace = (p: PlacedBlock, q: PlacedBlock) => p.loc === q.loc && (p.parent ?? '') === (q.parent ?? '')

/** Every block in the document, flat, keyed by id. A second block with an id already seen is dropped. */
function flatten(doc: AppData): BlockIndex {
  const index: BlockIndex = { blocks: new Map(), order: new Map() }
  const place = (blocks: Block[] | undefined, loc: string, parent?: string) => {
    for (const b of blocks ?? []) {
      if (index.blocks.has(b.id)) continue
      const { children, ...rest } = b
      index.blocks.set(b.id, { block: rest, loc, parent })
      const key = slot(loc, parent)
      index.order.set(key, [...(index.order.get(key) ?? []), b.id])
      if (children?.length) place(children, loc, b.id)
    }
  }
  const week = (w: Week, prefix: string) => {
    for (const k of DAY_KEYS) place(w.days?.[k], dayLoc(prefix, k))
  }
  week(doc.week, 'week')
  for (const w of doc.archive) week(w, `archive:${w.id}`)
  for (const l of doc.lists) {
    place(l.items, listLoc(l.id))
    for (const e of l.entries ?? []) place(e.blocks, entryLoc(l.id, e.id))
    if (l.template) place(l.template, templateLoc(l.id))
    for (const c of l.columns ?? []) place(c.blocks, columnLoc(l.id, c.id))
    for (const [date, bs] of Object.entries(l.schedule ?? {})) place(bs, schedulePrefix(l.id) + date)
  }
  return index
}

/** The containers a merged skeleton still has, so blocks whose container was removed can be moved back or dropped. */
function validLocs(skel: Rec): { locs: Set<string>; lists: Set<string> } {
  const locs = new Set<string>()
  const lists = new Set<string>()
  for (const k of DAY_KEYS) locs.add(dayLoc('week', k))
  for (const w of skel.archive as Rec[]) for (const k of DAY_KEYS) locs.add(dayLoc(`archive:${w.id as string}`, k))
  for (const l of skel.lists as Rec[]) {
    const id = l.id as string
    lists.add(id)
    locs.add(listLoc(id))
    locs.add(templateLoc(id))
    for (const e of (l.entries as Rec[] | undefined) ?? []) locs.add(entryLoc(id, e.id as string))
    for (const c of (l.columns as Rec[] | undefined) ?? []) locs.add(columnLoc(id, c.id as string))
  }
  return { locs, lists }
}

/** Where a block changed on both sides ends up: the side that moved it, or the newer document when both did. */
function mergePlace(b: PlacedBlock | undefined, l: PlacedBlock, r: PlacedBlock, localWins: boolean): PlacedBlock {
  if (samePlace(l, r)) return l
  if (b && samePlace(l, b)) return r
  if (b && samePlace(r, b)) return l
  return localWins ? l : r
}

/** Whether each parent up the chain is in the container `loc`, without a cycle. */
function hasValidParents(
  blocks: Map<string, PlacedBlock>,
  loc: string,
  parent: string | undefined,
  seen: Set<string>,
): boolean {
  if (!parent) return true
  const up = blocks.get(parent)
  if (up?.loc !== loc || seen.has(parent)) return false
  return hasValidParents(blocks, loc, up.parent, new Set([...seen, parent]))
}

function mergeBlockIndexes(
  base: BlockIndex,
  local: BlockIndex,
  remote: BlockIndex,
  localWins: boolean,
  valid: { locs: Set<string>; lists: Set<string> },
): BlockIndex {
  const blocks = new Map<string, PlacedBlock>()
  for (const id of new Set([...local.blocks.keys(), ...remote.blocks.keys()])) {
    const kept = mergeItem(base.blocks.get(id), local.blocks.get(id), remote.blocks.get(id), (b, l, r) => {
      const block = mergeObject(b?.block as unknown as Rec, l.block as unknown as Rec, r.block as unknown as Rec, localWins)
      const at = mergePlace(b, l, r, localWins)
      return { block: block as unknown as Block, loc: at.loc, parent: at.parent }
    })
    if (kept) blocks.set(id, kept)
  }

  // A block whose container was removed goes back to its container in the base, or is dropped with the container.
  const isValid = (loc: string) => {
    if (valid.locs.has(loc)) return true
    const m = /^schedule:([^:]+):/.exec(loc)
    return m !== null && valid.lists.has(m[1])
  }
  for (const [id, p] of blocks) {
    if (isValid(p.loc)) continue
    const was = base.blocks.get(id)
    if (was && isValid(was.loc)) blocks.set(id, { ...p, loc: was.loc, parent: was.parent })
    else blocks.delete(id)
  }
  // A block's parent must be in the same container, and parents must not form a cycle.
  for (const [id, p] of blocks) {
    if (!p.parent) continue
    if (!hasValidParents(blocks, p.loc, p.parent, new Set([id]))) blocks.set(id, { ...p, parent: undefined })
  }

  const members = new Map<string, Set<string>>()
  for (const [id, p] of blocks) {
    const key = slot(p.loc, p.parent)
    const set = members.get(key)
    if (set) set.add(id)
    else members.set(key, new Set([id]))
  }
  const order = new Map<string, string[]>()
  for (const [key, keep] of members) {
    order.set(key, mergeOrder(base.order.get(key), local.order.get(key) ?? [], remote.order.get(key) ?? [], keep, localWins))
  }
  return { blocks, order }
}

/* ---------- the document ---------- */

/** The document with every block taken out, so the rest can merge field by field. */
function skeleton(doc: AppData): Rec {
  const week = (w: Week): Rec => ({ ...w, days: {} })
  const { updatedAt: _stamp, ...rest } = doc
  void _stamp
  return {
    ...rest,
    week: week(doc.week),
    archive: doc.archive.map(week),
    lists: doc.lists.map((l) => ({
      ...l,
      items: [],
      ...(l.entries ? { entries: l.entries.map((e) => ({ ...e, blocks: [] })) } : {}),
      ...(l.template ? { template: [] } : {}),
      ...(l.columns ? { columns: l.columns.map((c) => ({ ...c, blocks: [] })) } : {}),
      ...(l.schedule ? { schedule: {} } : {}),
    })),
  }
}

/** Put the merged blocks back into the merged skeleton. */
function rebuild(skel: Rec, index: BlockIndex): AppData {
  const blocksAt = (loc: string, parent: string | undefined, seen: Set<string>): Block[] => {
    return (index.order.get(slot(loc, parent)) ?? []).flatMap((id) => {
      const p = index.blocks.get(id)
      if (!p || seen.has(id)) return []
      seen.add(id)
      const children = index.order.get(slot(loc, id))?.length ? blocksAt(loc, id, seen) : undefined
      seen.delete(id)
      return [children?.length ? { ...p.block, children } : p.block]
    })
  }
  const top = (loc: string) => blocksAt(loc, undefined, new Set())
  const week = (w: Rec, prefix: string): Week =>
    ({ ...w, days: Object.fromEntries(DAY_KEYS.map((k) => [k, top(dayLoc(prefix, k))])) }) as unknown as Week
  const schedule = (listId: string): Record<string, Block[]> => {
    const prefix = schedulePrefix(listId)
    const out: Record<string, Block[]> = {}
    for (const key of index.order.keys()) {
      if (!key.startsWith(prefix) || !key.endsWith('#')) continue
      const loc = key.slice(0, -1)
      const blocks = top(loc)
      if (blocks.length > 0) out[loc.slice(prefix.length)] = blocks
    }
    return out
  }
  const hasAny = (loc: string) => (index.order.get(slot(loc))?.length ?? 0) > 0
  const lists = (skel.lists as Rec[]).map((l) => {
    const id = l.id as string
    const sched = schedule(id)
    return {
      ...l,
      items: top(listLoc(id)),
      ...(l.entries
        ? { entries: (l.entries as Rec[]).map((e) => ({ ...e, blocks: top(entryLoc(id, e.id as string)) })) }
        : {}),
      ...(l.template || hasAny(templateLoc(id)) ? { template: top(templateLoc(id)) } : {}),
      ...(l.columns
        ? { columns: (l.columns as Rec[]).map((c) => ({ ...c, blocks: top(columnLoc(id, c.id as string)) })) }
        : {}),
      ...(l.schedule || Object.keys(sched).length > 0 ? { schedule: sched } : {}),
    }
  })
  return {
    ...skel,
    week: week(skel.week as Rec, 'week'),
    archive: (skel.archive as Rec[]).map((w) => week(w, `archive:${w.id as string}`)),
    lists,
  } as unknown as AppData
}

const EMPTY_BLOCK_INDEX: BlockIndex = { blocks: new Map(), order: new Map() }

/**
 * Merge `local` and `remote` against `base` (null when this device has never synced since the
 * merge shipped, in which case nothing counts as deleted). The result carries no `updatedAt`;
 * the caller stamps it. Keys that never leave the device come from `local`.
 */
export function mergeDocs(base: AppData | null, local: AppData, remote: AppData): AppData {
  const localWins = (local.updatedAt ?? 0) >= (remote.updatedAt ?? 0)
  const skel = mergeObject(base ? skeleton(base) : undefined, skeleton(local), skeleton(remote), localWins)
  const index = mergeBlockIndexes(base ? flatten(base) : EMPTY_BLOCK_INDEX, flatten(local), flatten(remote), localWins, validLocs(skel))
  const doc = rebuild(skel, index)
  const { anthropicKey: _anthropicKey, unsplashKey: _unsplashKey, geminiKey: _geminiKey, ...shared } = doc.settings
  const { anthropicKey, unsplashKey, geminiKey } = local.settings
  const settings = {
    ...shared,
    ...(anthropicKey ? { anthropicKey } : {}),
    ...(unsplashKey ? { unsplashKey } : {}),
    ...(geminiKey ? { geminiKey } : {}),
  }
  return { ...doc, settings, version: 1 }
}
