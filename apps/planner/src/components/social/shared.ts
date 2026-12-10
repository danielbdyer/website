// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Block, List } from '../../types'
import type { BlockRef, Loc } from '../../store'
import { dayDate, parseISODate, toISODate } from '../../week'
import { scheduledPosts, stageOf, withStage, type PlacedPost } from '../../social'

export type ScheduleLoc = Extract<Loc, { kind: 'schedule' }>

export const NONE: Block[] = []

export const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
/** A day as "Wed, Sep 23", for picking from a list. */
export const fmtDay = (iso: string) => parseISODate(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
export const fmtLong = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
export const todayISO = () => toISODate(new Date())

/** "Sep 21 – 27" inside one month, "Sep 28 – Oct 4" across two. */
export function rangeLabel(start: string, days: number): string {
  const a = parseISODate(start)
  const b = dayDate(start, days - 1)
  return a.getMonth() === b.getMonth() ? `${fmt(a)} – ${b.getDate()}` : `${fmt(a)} – ${fmt(b)}`
}

/** Finds an idea or post by id, in a lane or on a day. */
export function findPost(list: List, id: string): PlacedPost | undefined {
  const idea = list.items.find((b) => b.id === id)
  if (idea) return { block: idea, loc: { kind: 'list', listId: list.id } }
  return scheduledPosts(list).find((p) => p.block.id === id)
}

/**
 * Keeps a block at the stage it already reads as when it moves between a lane and a day: older
 * data carries no stage, and a bare idea dropped on a day would otherwise read as a draft there.
 */
export const keepStage = (b: Block, ref: BlockRef): Partial<Block> => withStage(b, stageOf(b, ref.loc.kind === 'schedule'))
