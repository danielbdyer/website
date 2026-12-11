// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { AppData, Block, DayKey, PageKind, Routine, RoutineDay, Week } from './types'
import { DAY_KEYS, WEEKDAYS } from './types'

const uid = () => crypto.randomUUID()

/**
 * An id derived from a seed, for blocks the app makes on its own (rollover copies, routine
 * instances). Two devices that derive the same block get the same id, so sync merges them
 * instead of keeping one of each.
 */
export function stableId(seed: string): string {
  return `s${hex(fnv(seed, 0x81_1C_9D_C5))}${hex(fnv(seed, 0x97_47_B2_8C))}`
}

/** An FNV-1a hash of the seed's UTF-16 code units, from the given offset basis. */
const fnv = (seed: string, basis: number): number =>
  // eslint-disable-next-line unicorn/prefer-code-point -- the hash reads code units, as it always has; reading code points would change every id derived from a seed outside the BMP
  Array.from({ length: seed.length }, (_, i) => seed.charCodeAt(i)).reduce((h, c) => Math.imul(h ^ c, 0x01_00_01_93), basis)

const hex = (h: number): string => (h >>> 0).toString(16).padStart(8, '0')

export function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** ISO date of the Monday of the week containing `d`. */
export function weekStart(d = new Date()): string {
  const date = new Date(d)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return toISODate(date)
}

export function emptyWeek(start: string): Week {
  return {
    id: uid(),
    start,
    days: Object.fromEntries(DAY_KEYS.map((k) => [k, []])) as unknown as Week['days'],
  }
}

export const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri'] as const

/** Every day a routine can land on, in week order. */
export const ROUTINE_DAYS: RoutineDay[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend']

/** `days` as a routine stores them: known days only, each once, in week order. */
export function orderDays(days: Iterable<RoutineDay>): RoutineDay[] {
  const chosen = new Set(days)
  return ROUTINE_DAYS.filter((d) => chosen.has(d))
}

/** The days a routine comes back on, in week order. */
export function routineDays(r: Routine): RoutineDay[] {
  return r.repeat === 'custom' ? orderDays(r.days ?? []) : [...WEEKDAY_KEYS]
}

/** How a routine repeats, for a badge or a reply: "every weekday", "every Wednesday", "on Mon, Wed, weekend", "every day". */
export function repeatLabel(r: Routine): string {
  const days = routineDays(r)
  if (days.length === 0) return 'never'
  if (days.length === ROUTINE_DAYS.length) return 'every day'
  if (days.length === WEEKDAY_KEYS.length && !days.includes('weekend')) return 'every weekday'
  const name = (d: RoutineDay) => (d === 'weekend' ? 'weekend' : WEEKDAYS.find((w) => w.key === d)!.label)
  if (days.length === 1) return `every ${name(days[0])}`
  return `on ${days.map((d) => (d === 'weekend' ? 'weekend' : name(d).slice(0, 3))).join(', ')}`
}

/** A fresh instance of a routine for one day; with a seed (the week and day), the same one on every device. */
export function routineInstance(r: Routine, seed?: string): Block {
  return {
    id: seed ? stableId(`routine:${r.id}:${seed}`) : uid(),
    type: 'todo',
    text: r.text,
    done: false,
    routineId: r.id,
    ...(r.minutes ? { minutes: r.minutes } : {}),
    ...(r.goalId ? { goalId: r.goalId } : {}),
  }
}

/** The index of a day's first block that isn't a calendar event: the events lead the day. */
const firstAfterEvents = (blocks: Block[]): number => {
  const first = blocks.findIndex((b) => !b.eventId)
  return first === -1 ? blocks.length : first
}

/** Give each day a routine covers an instance of it, where it doesn't have one yet. */
export function stampRoutines(week: Week, routines: Routine[]): Week {
  if (routines.length === 0) return week
  const stamp = (blocks: Block[], k: RoutineDay): Block[] => {
    const missing = routines.filter((r) => routineDays(r).includes(k) && !blocks.some((b) => b.routineId === r.id))
    if (missing.length === 0) return blocks
    // After the calendar events, ahead of the day's other to-dos.
    const cut = firstAfterEvents(blocks)
    return [...blocks.slice(0, cut), ...missing.map((r) => routineInstance(r, `${week.start}:${k}`)), ...blocks.slice(cut)]
  }
  const days = ROUTINE_DAYS.reduce((out, k) => ({ ...out, [k]: stamp(out[k], k) }), { ...week.days })
  return { ...week, days }
}

/** Take a routine off the days it no longer covers: open instances go, done ones stay as plain to-dos. */
export function trimRoutine(week: Week, routine: Routine): Week {
  const keep = new Set<DayKey>(routineDays(routine))
  const trim = (b: Block): Block[] => {
    if (b.routineId !== routine.id) return [b]
    return b.done ? [{ ...b, routineId: undefined }] : []
  }
  const days = DAY_KEYS.reduce(
    (out, k) => (keep.has(k) || !out[k].some((b) => b.routineId === routine.id) ? out : { ...out, [k]: out[k].flatMap(trim) }),
    { ...week.days },
  )
  return { ...week, days }
}

export function dayDate(start: string, offset: number): Date {
  const d = parseISODate(start)
  d.setDate(d.getDate() + offset)
  return d
}

export function formatWeekTitle(start: string): string {
  return parseISODate(start).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
}

export function formatWeekShort(start: string): string {
  return parseISODate(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Blocks saved before blocks had types are to-dos, at any depth. */
const migrateBlocks = (blocks: Block[]): Block[] =>
  blocks.map((b) => ({
    ...b,
    type: b.type ?? 'todo',
    children: b.children && migrateBlocks(b.children),
  }))

/** Calendar events lead each day; earlier imports appended them after the to-dos. */
const eventsFirst = (blocks: Block[]): Block[] => [
  ...blocks.filter((b) => b.eventId),
  ...blocks.filter((b) => !b.eventId),
]

const migrateWeek = (w: Week): Week => ({
  ...w,
  days: Object.fromEntries(
    DAY_KEYS.map((k) => [k, eventsFirst(migrateBlocks(w.days[k] ?? []))]),
  ) as unknown as Week['days'],
})

/** 'list' and 'doc' merged into one freeform Page kind; the other kinds, sources among them, stay as they are. */
const pageKind = (kind: PageKind | undefined): PageKind =>
  kind === 'journal' || kind === 'board' || kind === 'gantt' || kind === 'social' || kind === 'source' ? kind : 'doc'

/** Upgrade data saved before blocks existed: bare items become to-dos. */
export function migrate(data: AppData): AppData {
  return {
    ...data,
    week: migrateWeek(data.week),
    archive: data.archive.map(migrateWeek),
    folders: data.folders ?? [],
    routines: data.routines ?? [],
    lists: data.lists.map((l) => ({ ...l, kind: pageKind(l.kind), items: migrateBlocks(l.items) })),
  }
}

/**
 * Unfinished to-dos, including ones nested inside toggles, under calendar
 * events or under other to-dos, as fresh flat copies that count one more
 * rollover. Events belong to their week and recurring to-dos regenerate, so
 * neither is carried.
 */
function unfinishedTodos(blocks: Block[], seed: string): Block[] {
  return blocks.flatMap((b) => {
    const nested = unfinishedTodos(b.children ?? [], seed)
    if (b.eventId || b.routineId) return nested
    if (b.type === 'todo' && !b.done) {
      return [
        { ...b, id: stableId(`carry:${b.id}:${seed}`), children: undefined, carried: true, carries: (b.carries ?? 0) + 1 },
        ...nested,
      ]
    }
    return nested
  })
}

/**
 * Fresh copies with completed to-dos removed; other block types survive, and
 * the to-dos still open have sat through one more rollover.
 */
function pruneDone(blocks: Block[], seed: string): Block[] {
  return blocks.flatMap((b) =>
    b.type === 'todo' && b.done
      ? []
      : [
          {
            ...b,
            id: stableId(`keep:${b.id}:${seed}`),
            carries: b.type === 'todo' ? (b.carries ?? 0) + 1 : b.carries,
            children: b.children && pruneDone(b.children, seed),
          },
        ],
  )
}

/**
 * Archive the stored week untouched, start the week beginning `start`, and copy
 * unfinished weekday to-dos into Notes for triage (marked `carried`). Notes keeps
 * everything except completed to-dos. Everything the rollover creates gets an id
 * derived from what it came from, so two devices rolling the same week over
 * produce the same blocks and sync merges them rather than doubling them.
 */
function rollover(data: AppData, start: string): AppData {
  const carried = DAY_KEYS.filter((k) => k !== 'notes').flatMap((k) =>
    unfinishedTodos(data.week.days[k], start),
  )
  const fresh = stampRoutines({ ...emptyWeek(start), id: stableId(`week:${start}`) }, data.routines ?? [])
  const notes = [...pruneDone(data.week.days.notes, start), ...carried]
  return { ...data, week: { ...fresh, days: { ...fresh.days, notes } }, archive: [data.week, ...data.archive] }
}

/** If the stored week is older than the current one, roll it over into a fresh current week. */
export function rolloverIfNeeded(data: AppData): AppData {
  const current = weekStart()
  return data.week.start >= current ? data : rollover(data, current)
}

export function isWeekend(d = new Date()): boolean {
  const dow = d.getDay()
  return dow === 0 || dow === 6
}

/** ISO date of the Monday after the week containing `d`. */
export function nextWeekStart(d = new Date()): string {
  const date = parseISODate(weekStart(d))
  date.setDate(date.getDate() + 7)
  return toISODate(date)
}

/**
 * The weekdays of the week beginning `start` that are still ahead, today included: where
 * something new can land. All five once next week is up early; none on a weekend while the
 * board still shows the week that is ending.
 */
export function weekdaysAhead(start: string, now = new Date()): DayKey[] {
  const today = toISODate(now)
  return WEEKDAYS.flatMap((d) => (toISODate(dayDate(start, d.offset)) >= today ? [d.key] : []))
}

/**
 * `count` picks from `days` at random but spread evenly: every pass hands one to each day in
 * a fresh shuffled order before any day gets a second. Empty when there are no days.
 */
export function dealAcross<T>(days: readonly T[], count: number, random: () => number = Math.random): T[] {
  if (days.length === 0 || count <= 0) return []
  const pass = shuffle(days, random)
  return [...pass.slice(0, count), ...dealAcross(days, count - pass.length, random)]
}

/** A Fisher–Yates shuffle of a copy of `items`, swapping from the last place down to the second. */
const shuffle = <T>(items: readonly T[], random: () => number): T[] =>
  Array.from({ length: Math.max(items.length - 1, 0) }, (_, k) => items.length - 1 - k).reduce((pass, i) => {
    const j = Math.floor(random() * (i + 1))
    return pass.with(i, pass[j]).with(j, pass[i])
  }, [...items])

/**
 * Whether the week can be closed early: it is Saturday or Sunday and the board still
 * shows the week that is ending, so the review and the triage into next week can
 * happen now instead of waiting for Monday's rollover.
 */
export function canStartNextWeek(data: AppData, now = new Date()): boolean {
  return isWeekend(now) && data.week.start === weekStart(now)
}

/**
 * The weekend head start: the rollover Monday would do, done now. The week goes to
 * the archive with its review open, next week takes the board, and whatever was left
 * (the weekend's open to-dos included) waits in Notes. Unchanged when it is not the
 * weekend or next week is already up.
 */
export function earlyRollover(data: AppData, now = new Date()): AppData {
  return canStartNextWeek(data, now) ? rollover(data, nextWeekStart(now)) : data
}

/** ISO-8601 week number of the week starting on `start` (a Monday). */
export function weekNumber(start: string): number {
  const thu = dayDate(start, 3)
  const jan4 = new Date(thu.getFullYear(), 0, 4)
  const jan4Week = new Date(jan4)
  jan4Week.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7))
  return Math.round((thu.getTime() - jan4Week.getTime()) / (7 * 86_400_000)) + 1
}

/** "Aug 31 – Sep 6" */
export function formatWeekRange(start: string): string {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return `${fmt(parseISODate(start))} – ${fmt(dayDate(start, 6))}`
}

/** Every block, with the blocks nested under it after it. */
const everyBlock = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...everyBlock(b.children ?? [])])

/** Open and done to-do counts, including ones nested inside toggles. */
export function countTodos(blocks: Block[]): { open: number; done: number } {
  const todos = everyBlock(blocks).filter((b) => b.type === 'todo')
  const done = todos.filter((b) => b.done).length
  return { open: todos.length - done, done }
}

export function weekTotals(week: Week): { open: number; done: number } {
  return countTodos(DAY_KEYS.flatMap((k) => week.days[k]))
}

/** The most recent archived week, while its Monday review is still open. */
export function pendingReview(data: AppData): Week | null {
  const last = data.archive[0]
  return last && !last.reviewed ? last : null
}

/** How many rollovers a to-do has survived; older data only knows that it was carried once. */
export function carryCount(b: Block): number {
  return b.carries ?? (b.carried ? 1 : 0)
}

/** To-dos at any depth, leaving calendar events out: they are attended, not done. */
function workTodos(blocks: Block[]): Block[] {
  return blocks.flatMap((b) => {
    const nested = workTodos(b.children ?? [])
    return b.type === 'todo' && !b.eventId ? [b, ...nested] : nested
  })
}

export interface DayStat {
  key: DayKey
  done: number
  total: number
}

export interface ReviewStats {
  /** To-dos checked off anywhere in the week, Notes included. */
  done: number
  /** What rolled into Notes: the day cards' unfinished to-dos. */
  carried: number
  /** Of the day cards' to-dos, the share that got done (0–100), or null with nothing to measure. */
  finished: number | null
  /** Monday to Friday and the weekend. */
  days: DayStat[]
  /** The day with the most to-dos done; null when nothing was. */
  bestDay: DayKey | null
  /** Done to-dos by day, in week order, for days that have any. */
  doneByDay: { key: DayKey; blocks: Block[] }[]
}

/** The numbers behind the Monday review of an archived week. */
export function reviewStats(week: Week): ReviewStats {
  const dayKeys: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend']
  const days = dayKeys.map((key) => {
    const todos = workTodos(week.days[key])
    return { key, done: todos.filter((t) => t.done).length, total: todos.length }
  })
  const doneByDay = DAY_KEYS.flatMap((key) => {
    const blocks = workTodos(week.days[key]).filter((t) => t.done)
    return blocks.length > 0 ? [{ key, blocks }] : []
  })
  const done = doneByDay.reduce((n, g) => n + g.blocks.length, 0)
  const doneOnDays = days.reduce((n, d) => n + d.done, 0)
  const carried = dayKeys.flatMap((k) => unfinishedTodos(week.days[k], week.start)).length
  const planned = doneOnDays + carried
  const best = days.reduce<DayStat | null>((b, d) => (d.done > 0 && (!b || d.done > b.done) ? d : b), null)
  return {
    done,
    carried,
    finished: planned ? Math.round((doneOnDays / planned) * 100) : null,
    days,
    bestDay: best?.key ?? null,
    doneByDay,
  }
}
