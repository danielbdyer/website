// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { AppData, Block, DayKey, List, Week } from './types'
import { DAY_KEYS } from './types'
import { TAG_COLORS, type Loc } from './store'
import { plainText } from './text'
import { blockMinutes, formatMinutes } from './capacity'
import { formatWeekShort } from './week'

/**
 * A goal is a block of type `goal` on a page marked "Use for goals", or on any page that holds one.
 * Any item anywhere may carry one optional `goalId`; most carry none, and nothing here assumes otherwise.
 */

export interface Goal {
  id: string
  block: Block
  /** The goal's name as plain text. */
  name: string
  /**
   * The name to show and match: the name alone, or "name · page" when another goal on another
   * page has the same name, so two "Launch" goals can be told apart.
   */
  label: string
  /** The goal's colour, from the tag palette. */
  hue: string
  /** The goals page it sits on. */
  pageId: string
  /** That page's name. */
  page: string
}

const holds = new WeakMap<Block[], boolean>()

/** Whether a Goal block sits anywhere in these blocks. Remembered per array, so a page is scanned once per edit. */
export function holdsGoal(blocks: Block[]): boolean {
  let hit = holds.get(blocks)
  if (hit === undefined) {
    hit = blocks.some((b) => b.type === 'goal' || (!!b.children?.length && holdsGoal(b.children)))
    holds.set(blocks, hit)
  }
  return hit
}

/**
 * Whether a page is a goals page: one marked "Use for goals", the one the older single-page setting
 * names, or any page that holds a Goal block. A page that holds a goal counts even when it was unmarked
 * (or was never marked on this device), so links to its goals keep working.
 */
export const isGoalsPage = (data: AppData, list: List): boolean =>
  !!list.goals || list.id === data.settings.goalsPageId || holdsGoal(list.items)

/** Every goals page, in sidebar order. A fresh array each call; selectors want `goals()` or `isGoalsList()`. */
export const goalsPages = (data: AppData): List[] => data.lists.filter((l) => isGoalsPage(data, l))

export const isGoalsList = (data: AppData, listId?: string): boolean => {
  const list = listId ? data.lists.find((l) => l.id === listId) : undefined
  return !!list && isGoalsPage(data, list)
}

/** A stable palette index for a goal that never chose a colour. */
function hueIndex(id: string): number {
  const h = Array.from({ length: id.length }, (_, i) => id.codePointAt(i) ?? 0).reduce((acc, c) => (acc * 31 + c) >>> 0, 0)
  return h % TAG_COLORS.length
}

export const goalHue = (b: Block): string => TAG_COLORS[(b.hue ?? hueIndex(b.id)) % TAG_COLORS.length]

/** Every block in these blocks and their children, depth first. */
const allBlocks = (blocks: Block[]): Block[] =>
  blocks.flatMap((b) => (b.children?.length ? [b, ...allBlocks(b.children)] : [b]))

/** The estimated minutes of these blocks, added up. */
const totalMinutes = (blocks: Block[]): number => blocks.reduce((n, b) => n + blockMinutes(b).minutes, 0)

function goalFromBlock(b: Block, page: List): Goal {
  const name = plainText(b.text).trim() || 'Untitled goal'
  return { id: b.id, block: b, name, label: name, hue: goalHue(b), pageId: page.id, page: page.name }
}

const goalsIn = (blocks: Block[], page: List): Goal[] =>
  allBlocks(blocks).flatMap((b) => (b.type === 'goal' ? [goalFromBlock(b, page)] : []))

/** Adds the page's name to the label of each goal that shares its name with a goal on another page. */
function withPageLabels(list: Goal[]): Goal[] {
  const pagesByName = new Map<string, Set<string>>()
  for (const g of list) {
    const key = g.name.toLowerCase()
    pagesByName.set(key, (pagesByName.get(key) ?? new Set()).add(g.pageId))
  }
  return list.map((g) => ((pagesByName.get(g.name.toLowerCase())?.size ?? 0) > 1 ? { ...g, label: `${g.name} · ${g.page}` } : g))
}

let cache: { pages: { id: string; name: string; items: Block[] }[]; list: Goal[] } | null = null

/** Every goal on every goals page, in page order. The same array comes back until one of those pages changes, so selectors stay stable. */
export function goals(data: AppData): Goal[] {
  const pages = goalsPages(data)
  if (
    cache?.pages.length === pages.length &&
    pages.every((p, i) => p.id === cache!.pages[i].id && p.name === cache!.pages[i].name && p.items === cache!.pages[i].items)
  ) {
    return cache.list
  }
  const list = pages.flatMap((p) => goalsIn(p.items, p))
  cache = { pages: pages.map((p) => ({ id: p.id, name: p.name, items: p.items })), list: withPageLabels(list) }
  return cache.list
}

export const goalById = (data: AppData, id?: string): Goal | undefined =>
  id ? goals(data).find((g) => g.id === id) : undefined

export const isGoalsLoc = (data: AppData, loc?: Loc): boolean => !!loc && loc.kind === 'list' && isGoalsList(data, loc.listId)

export interface GoalLink {
  day: DayKey
  block: Block
  parentId?: string
}

function linksIn(blocks: Block[], goalId: string, day: DayKey, parentId?: string): GoalLink[] {
  return blocks.flatMap((b) => [
    ...(b.goalId === goalId ? [{ day, block: b, parentId }] : []),
    ...(b.children?.length ? linksIn(b.children, goalId, day, b.id) : []),
  ])
}

/** Every day except Notes. Notes holds unplanned items, so it is left out of time and balance readouts. */
const PLANNED: DayKey[] = DAY_KEYS.filter((d) => d !== 'notes')

/**
 * Everything on the week that serves a goal, in column order with Notes last. An item linked from
 * any column of the week shows under its goal; whether it is planned is a separate question.
 */
export function weekLinks(week: Week, goalId: string): GoalLink[] {
  return DAY_KEYS.flatMap((day) => linksIn(week.days[day] ?? [], goalId, day))
}

/** The links on planned days only, for anything that measures the week's plan. */
export const plannedLinks = (week: Week, goalId: string): GoalLink[] => weekLinks(week, goalId).filter((l) => l.day !== 'notes')

export interface GoalStats {
  /** Estimated time on planned days; a Notes item counts as open or done but not as time this week. */
  minutes: number
  open: number
  done: number
  /** Start of the most recent archived week with an item for this goal, when this week has none. */
  lastTouched?: string
}

export function goalStats(week: Week, archive: Week[], goalId: string): GoalStats {
  const links = weekLinks(week, goalId)
  const minutes = totalMinutes(links.flatMap((l) => (l.day === 'notes' ? [] : [l.block])))
  const todos = links.filter((l) => l.block.type === 'todo')
  const done = todos.filter((l) => l.block.done).length
  const open = todos.length - done
  // Archived weeks are newest first.
  const lastTouched = links.length === 0 ? archive.find((w) => weekLinks(w, goalId).length > 0)?.start : undefined
  return { minutes, open, done, lastTouched }
}

/** "3h 45m this week · 2 open · 2 done", or "Nothing this week" when the week has nothing for the goal. */
export function readout(stats: GoalStats): string {
  if (!stats.open && !stats.done && !stats.minutes) {
    return stats.lastTouched ? `Nothing this week · last touched ${formatWeekShort(stats.lastTouched)}` : 'Nothing this week'
  }
  const parts = [
    stats.minutes ? `${formatMinutes(stats.minutes)} this week` : null,
    stats.open ? `${stats.open} open` : null,
    stats.done ? `${stats.done} done` : null,
  ]
  return parts.filter(Boolean).join(' · ')
}

/** Every block on the week's planned days, with nested blocks. */
const plannedBlocks = (week: Week): Block[] => PLANNED.flatMap((day) => allBlocks(week.days[day] ?? []))

/** How much of the week is on a goal: planned to-dos with a link, over all planned to-dos. */
export function weekAlignment(week: Week): { linked: number; total: number } {
  const todos = plannedBlocks(week).filter((b) => b.type === 'todo' && !b.eventId)
  return { linked: todos.filter((b) => b.goalId).length, total: todos.length }
}


/* ---------- where the time went ---------- */

export interface GoalShare {
  goal: Goal
  /** Estimated minutes behind the done to-dos on the week, and how many there were. */
  doneMinutes: number
  doneCount: number
  openMinutes: number
  openCount: number
  /** Nothing planned on the week at all. */
  unplanned: boolean
  /** For an unplanned goal: the start of the most recent earlier week that had something for it. */
  lastTouched?: string
}

export interface Balance {
  goals: GoalShare[]
  /** Finished time and items that were not on any goal. */
  unlinkedDoneMinutes: number
  unlinkedDoneCount: number
  totalDoneMinutes: number
  totalDoneCount: number
}

function goalShare(goal: Goal, week: Week, earlier: Week[]): GoalShare {
  const links = plannedLinks(week, goal.id)
  const todos = links.flatMap((l) => (l.block.type === 'todo' ? [l.block] : []))
  const done = todos.filter((b) => b.done)
  const open = todos.filter((b) => !b.done)
  const unplanned = links.length === 0
  const share: GoalShare = {
    goal,
    doneMinutes: totalMinutes(done),
    doneCount: done.length,
    openMinutes: totalMinutes(open),
    openCount: open.length,
    unplanned,
  }
  return unplanned ? { ...share, lastTouched: earlier.find((w) => plannedLinks(w, goal.id).length > 0)?.start } : share
}

/** How a week's finished work split across the goals. `earlier` are the weeks before it, newest first. */
export function goalBalance(all: Goal[], week: Week, earlier: Week[]): Balance {
  const shares = all.map((goal) => goalShare(goal, week, earlier))
  const ids = new Set(all.map((g) => g.id))
  const unlinkedDone = plannedBlocks(week).filter(
    (b) => b.type === 'todo' && b.done && !b.eventId && !(b.goalId && ids.has(b.goalId)),
  )
  const unlinkedDoneMinutes = totalMinutes(unlinkedDone)
  const unlinkedDoneCount = unlinkedDone.length
  const totalDoneMinutes = shares.reduce((n, s) => n + s.doneMinutes, 0) + unlinkedDoneMinutes
  const totalDoneCount = shares.reduce((n, s) => n + s.doneCount, 0) + unlinkedDoneCount
  return { goals: shares, unlinkedDoneMinutes, unlinkedDoneCount, totalDoneMinutes, totalDoneCount }
}

const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

/** "a, b, and c" */
function list(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1) ?? ''}`
}

/**
 * The balance in two sentences: where the finished time went ("60% of your finished time went to
 * hiring, the migration got 45m, and mentoring got nothing"), then which goals had nothing planned.
 */
export function describeBalance(b: Balance, when = 'this week'): string {
  if (b.goals.length === 0) return 'There are no goals yet.'
  return [...describeFinished(b, when), describeUnplanned(b, when)].join(' ')
}

/** The sentences on where the finished time went. */
function describeFinished(b: Balance, when: string): string[] {
  const countOnly = b.goals.filter((s) => s.doneMinutes === 0 && s.doneCount > 0)
  if (b.totalDoneMinutes > 0) {
    const withTime = b.goals.filter((s) => s.doneMinutes > 0).toSorted((x, y) => y.doneMinutes - x.doneMinutes)
    const nothingDone = b.goals.filter((s) => s.doneCount === 0)
    const parts = [
      ...withTime.map((s, i) =>
        i === 0
          ? `${pct(s.doneMinutes, b.totalDoneMinutes)} of your finished time went to ${s.goal.label} (${formatMinutes(s.doneMinutes)}, ${s.doneCount} done)`
          : `${s.goal.label} got ${formatMinutes(s.doneMinutes)} (${s.doneCount} done)`,
      ),
      ...countOnly.map((s) => `${s.goal.label} had ${s.doneCount} done with no estimate`),
      ...nothingDone.map((s) => `${s.goal.label} got nothing`),
    ]
    const unlinked =
      b.unlinkedDoneMinutes > 0
        ? [`${pct(b.unlinkedDoneMinutes, b.totalDoneMinutes)} (${formatMinutes(b.unlinkedDoneMinutes)}, ${b.unlinkedDoneCount} done) wasn't on any goal.`]
        : []
    return [list(parts) + '.', ...unlinked]
  }
  if (b.totalDoneCount > 0) {
    const parts = [
      ...countOnly.map((s) => `${s.goal.label} ${s.doneCount}`),
      ...(b.unlinkedDoneCount ? [`not on a goal ${b.unlinkedDoneCount}`] : []),
    ]
    return [`Finished ${when} by count, since none of it had an estimate: ${parts.join(', ')}.`]
  }
  return [`Nothing was finished ${when}.`]
}

/** The sentence on which goals had nothing planned. */
function describeUnplanned(b: Balance, when: string): string {
  const unplanned = b.goals.filter((s) => s.unplanned)
  if (unplanned.length === 0) return `Every goal had something on the week.`
  return `Nothing planned ${when} for ${list(unplanned.map((s) => `${s.goal.label} (${s.lastTouched ? `last touched ${formatWeekShort(s.lastTouched)}` : 'never'})`))}.`
}
