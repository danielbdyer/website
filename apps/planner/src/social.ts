// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Block, BoardTag, List } from './types'
import type { Loc } from './store'
import { dayDate, toISODate, weekStart } from './week'
import { isWorkingDay, nextWorkingDay, prevWorkingDay } from './workback'

/**
 * A social page holds ideas and drafts in two lanes at the top, and the weeks ahead below. A post's stage
 * (idea, draft, scheduled, posted) and its place (a lane, or a day) are independent: an idea can be
 * put on a day and still show in the Ideas lane, and so can a draft. Only scheduled and posted posts
 * count toward a platform's weekly target.
 */

/** Post properties on a social page, stored on the block like board card fields. */
export const PLATFORMS_FIELD = 'platforms'
export const STATUS_FIELD = 'status'

export type Stage = 'idea' | 'draft' | 'scheduled' | 'posted'
export const STAGES: readonly Stage[] = ['idea', 'draft', 'scheduled', 'posted']
export const STAGE_LABEL: Record<Stage, string> = { idea: 'Idea', draft: 'Draft', scheduled: 'Scheduled', posted: 'Posted' }

/**
 * What a post on a day shows: its stage, or, once its day has passed, unconfirmed for a scheduled
 * post and lapsed for a draft. Both need someone to confirm whether the post went out.
 */
export type PostState = Stage | 'unconfirmed' | 'lapsed'

/** The state a post on a passed day shows, by its stage. */
const PAST_STATE: Record<Stage, PostState> = { idea: 'idea', draft: 'lapsed', scheduled: 'unconfirmed', posted: 'posted' }

/** The stage a post was at before its day passed, by its state. */
const STATE_STAGE: Record<PostState, Stage> = {
  idea: 'idea',
  draft: 'draft',
  scheduled: 'scheduled',
  posted: 'posted',
  unconfirmed: 'scheduled',
  lapsed: 'draft',
}

/** True when the post's day has passed and nobody has confirmed that it went out. */
export const needsConfirmation = (state: PostState): boolean => state === 'unconfirmed' || state === 'lapsed'

/** The stage a post was at before its day passed. */
export const stageOfState = (state: PostState): Stage => STATE_STAGE[state]

export const platformIds = (b: Block): string[] => (b.fields?.[PLATFORMS_FIELD] ?? '').split(',').filter(Boolean)

const isStage = (s: unknown): s is Stage => typeof s === 'string' && (STAGES as readonly string[]).includes(s)

/**
 * The post's stage. Older data carries no stage, so a bare block in the lanes is an idea and a
 * bare block on a day is a draft (what the week view used to show). Scheduled and posted only mean
 * something on a day; off the calendar they read as drafts.
 */
export function stageOf(b: Block, onCalendar: boolean): Stage {
  const s = b.fields?.[STATUS_FIELD]
  if (!isStage(s)) return onCalendar ? 'draft' : 'idea'
  if (!onCalendar && (s === 'scheduled' || s === 'posted')) return 'draft'
  return s
}

/**
 * A scheduled post whose day has passed is unconfirmed until someone confirms it went out; a draft
 * on a day that has passed has lapsed, and needs the same confirmation. Ideas and posted posts keep
 * their stage.
 */
export function stateOf(b: Block, date: string, today: string): PostState {
  const stage = stageOf(b, true)
  return date >= today ? stage : PAST_STATE[stage]
}

/** True when the post counts toward a platform's target: scheduled, unconfirmed or posted. Ideas and drafts do not. */
export const isCommitted = (state: PostState): boolean => state === 'scheduled' || state === 'posted' || state === 'unconfirmed'

/** The patch that puts a block at a stage, keeping its other fields. */
export const withStage = (b: Block, stage: Stage): Partial<Block> => ({ fields: { ...b.fields, [STATUS_FIELD]: stage } })

/** The next stage a click on the status moves to. Off the calendar only idea and draft make sense. */
export function nextStage(stage: Stage, onCalendar: boolean): Stage {
  if (!onCalendar) return stage === 'idea' ? 'draft' : 'idea'
  return STAGES[(STAGES.indexOf(stage) + 1) % STAGES.length]
}

/** A post on a social page and where it is: in a lane, or on a day. */
export interface PlacedPost {
  block: Block
  loc: Loc
  /** Set when the block is on a day. */
  date?: string
}

const laneLoc = (list: List): Loc => ({ kind: 'list', listId: list.id })

/** Every block on the page's days, by date. */
export function scheduledPosts(list: List): PlacedPost[] {
  return Object.keys(list.schedule ?? {})
    .toSorted()
    .flatMap((date) =>
      (list.schedule?.[date] ?? []).map((block): PlacedPost => ({ block, loc: { kind: 'schedule', listId: list.id, date }, date })),
    )
}

/** Every idea (or draft) on the page: the lane's own rows in their order, then the ones on days, by date. */
export function laneBlocks(list: List, stage: 'idea' | 'draft'): PlacedPost[] {
  const own = list.items.flatMap((block): PlacedPost[] => (stageOf(block, false) === stage ? [{ block, loc: laneLoc(list) }] : []))
  const onDays = scheduledPosts(list).filter((p) => stageOf(p.block, true) === stage)
  return [...own, ...onDays]
}

/** Scheduled posts whose day has passed and that nobody has confirmed as posted, oldest first. */
export function unconfirmedPosts(list: List, today: string): PlacedPost[] {
  return scheduledPosts(list).filter((p) => stateOf(p.block, p.date!, today) === 'unconfirmed')
}

/** Drafts on a day that has passed, oldest first. They are still drafts, so they need confirming too. */
export function lapsedDrafts(list: List, today: string): PlacedPost[] {
  return scheduledPosts(list).filter((p) => stateOf(p.block, p.date!, today) === 'lapsed')
}

/** Every post on the page that needs confirming, unconfirmed posts and lapsed drafts together, oldest first. */
export function postsToConfirm(list: List, today: string): PlacedPost[] {
  return scheduledPosts(list).filter((p) => needsConfirmation(stateOf(p.block, p.date!, today)))
}

/** The seven ISO dates of the week starting `start`. */
const weekDates = (start: string): string[] => Array.from({ length: 7 }, (_, i) => toISODate(dayDate(start, i)))

/** Committed posts per platform in the week starting `start`, leaving out the block `except` (one being moved). */
export function weekCounts(list: List, start: string, today: string, except?: string): Map<string, number> {
  const ids = weekDates(start).flatMap((date) =>
    (list.schedule?.[date] ?? []).flatMap((b) => (b.id !== except && isCommitted(stateOf(b, date, today)) ? platformIds(b) : [])),
  )
  return ids.reduce((counts, id) => counts.set(id, (counts.get(id) ?? 0) + 1), new Map<string, number>())
}

export interface Tally {
  tag: BoardTag
  count: number
  /** True when the week has met this platform's target (or it has none). */
  met: boolean
}

/** Each platform's committed count for the week against its target, for the gutter beside the row. */
export function weekTally(list: List, start: string, today: string): Tally[] {
  const counts = weekCounts(list, start, today)
  return (list.tags ?? []).map((tag) => {
    const count = counts.get(tag.id) ?? 0
    return { tag, count, met: !tag.target || count >= tag.target }
  })
}

/** How many days ahead `nextDayWithRoom` looks: eight weeks. */
const DAYS_AHEAD = 56

/** The first of `days` with no committed post on it other than `block`. */
function firstFreeDay(list: List, block: Block, days: Date[], today: string): Date | undefined {
  return days.find((d) => {
    const date = toISODate(d)
    return !(list.schedule?.[date] ?? []).some((b) => b.id !== block.id && isCommitted(stateOf(b, date, today)))
  })
}

/** The first of `days` whose week is still under every one of `targets`, not counting `block`. Counts each week once. */
function firstDayUnderTargets(list: List, block: Block, days: Date[], targets: BoardTag[], today: string): Date | undefined {
  const weeks = new Map<string, Map<string, number>>()
  const countsFor = (start: string): Map<string, number> => {
    const cached = weeks.get(start)
    if (cached) return cached
    const counts = weekCounts(list, start, today, block.id)
    weeks.set(start, counts)
    return counts
  }
  return days.find((d) => {
    const counts = countsFor(weekStart(d))
    return targets.every((t) => (counts.get(t.id) ?? 0) < (t.target ?? 0))
  })
}

/**
 * The first day from `from` on where this post fits under its platforms' weekly targets; with no
 * targets to respect, the first day with nothing committed on it. Looks eight weeks ahead and falls
 * back to `from` itself.
 */
export function nextDayWithRoom(list: List, block: Block, from: string, today: string): string {
  const tags = list.tags ?? []
  const targets = platformIds(block).flatMap((id) => {
    const tag = tags.find((t) => t.id === id)
    return tag?.target ? [tag] : []
  })
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => dayDate(from, i))
  const day = targets.length === 0 ? firstFreeDay(list, block, days, today) : firstDayUnderTargets(list, block, days, targets, today)
  return day ? toISODate(day) : from
}

/* ————— campaigns: the posts around an event ————— */

export type BeatKey = 'announce' | 'teaser' | 'day-of' | 'recap' | 'newsletter'

export interface Beat {
  key: BeatKey
  label: string
  /** Calendar days from the event. A date on a weekend moves to the nearest working day on the event's side. */
  offset: number
  /** Goes to the newsletter-like platforms rather than the social ones. */
  newsletter?: boolean
  text: (event: string) => string
  /** What the post is for, kept under it as a note. */
  note: string
}

/** The beats of a campaign around a talk or a launch, earliest first. */
export const BEATS: readonly Beat[] = [
  {
    key: 'announce',
    label: 'Announce',
    offset: -14,
    text: (e) => `Announcing: ${e}`,
    note: 'Two weeks out. What it is, when and where, why to come, how to sign up.',
  },
  {
    key: 'teaser',
    label: 'Teaser',
    offset: -7,
    text: (e) => `One week out: ${e}`,
    note: 'One week out. One concrete thing people will learn, or the question it answers.',
  },
  {
    key: 'day-of',
    label: 'Day of',
    offset: 0,
    text: (e) => `Today: ${e}`,
    note: 'Today. Where to watch, when it starts, and a thread to follow along.',
  },
  {
    key: 'recap',
    label: 'Recap',
    offset: 2,
    text: (e) => `How ${e} went`,
    note: 'Two days after. Slides or the recording, the three points that landed, thanks.',
  },
  {
    key: 'newsletter',
    label: 'Write-up',
    offset: 7,
    newsletter: true,
    text: (e) => `${e.charAt(0).toUpperCase()}${e.slice(1)}: the write-up`,
    note: 'A week after. The long version: the argument, what you would change, links.',
  },
]

export const BEAT_KEYS: readonly BeatKey[] = BEATS.map((b) => b.key)

/** Platforms that carry long-form mail rather than posts. */
export const NEWSLETTER_LIKE = /substack|newsletter|letter|mail|beehiiv|buttondown|ghost/i

export interface CampaignPost {
  key: BeatKey
  label: string
  date: string
  text: string
  note: string
  /** Platform names, as given. */
  platforms: string[]
}

export interface CampaignPlan {
  posts: CampaignPost[]
  /** Beats left out, each with the reason. */
  skipped: string[]
}

/** What `planCampaign` takes: the event, its date, today, the platforms, and optionally which beats to plan. */
interface CampaignRequest {
  event: string
  date: string
  today: string
  platforms: string[]
  beats?: BeatKey[]
}

/** The platforms a beat goes to: newsletter-like ones for the write-up, the social ones (or all, with none) for the rest. */
function beatPlatforms(b: Beat, platforms: string[]): string[] {
  if (b.newsletter) return platforms.filter((n) => NEWSLETTER_LIKE.test(n))
  const social = platforms.filter((n) => !NEWSLETTER_LIKE.test(n))
  return social.length > 0 ? social : platforms
}

/**
 * The beat's day, moved off a weekend: a post before the event to the Friday before, a post after it
 * to the Monday after. The event's own post stays on its day.
 */
function workingDate(b: Beat, o: CampaignRequest): string {
  const day = dayDate(o.date, b.offset)
  if (b.offset === 0 || isWorkingDay(day)) return toISODate(day)
  return toISODate(b.offset < 0 ? prevWorkingDay(day) : nextWorkingDay(day))
}

/** The beat's date, or `undefined` when its day has passed. A beat before an event still to come moves to today instead. */
function beatDate(b: Beat, o: CampaignRequest): string | undefined {
  const date = workingDate(b, o)
  if (date >= o.today) return date
  return b.offset < 0 && o.date >= o.today ? o.today : undefined
}

/**
 * The dates and platforms for each beat of a campaign, earliest first. A beat
 * is skipped when it has no platform, when its day has passed, or when an earlier beat has its day.
 */
export function planCampaign(o: CampaignRequest): CampaignPlan {
  const wanted = o.beats?.length ? BEATS.filter((b) => o.beats?.includes(b.key)) : BEATS
  return wanted.reduce<CampaignPlan>(
    (plan, b) => {
      const platforms = beatPlatforms(b, o.platforms)
      if (platforms.length === 0) return { ...plan, skipped: [...plan.skipped, `${b.label}: no newsletter platform among ${o.platforms.join(', ')}`] }
      const date = beatDate(b, o)
      if (!date) return { ...plan, skipped: [...plan.skipped, `${b.label}: its day (${workingDate(b, o)}) has passed`] }
      if (plan.posts.some((p) => p.date === date)) return { ...plan, skipped: [...plan.skipped, `${b.label}: its day (${date}) already has an earlier beat`] }
      const post: CampaignPost = { key: b.key, label: b.label, date, text: b.text(o.event), note: b.note, platforms }
      return { ...plan, posts: [...plan.posts, post] }
    },
    { posts: [], skipped: [] },
  )
}

/** The counts in the page header: ideas and drafts wherever they are, and posts meant to go out. */
export function pageCounts(list: List): { ideas: number; drafts: number; posts: number } {
  const stages = [...list.items.map((b) => stageOf(b, false)), ...scheduledPosts(list).map((p) => stageOf(p.block, true))]
  const ideas = stages.filter((s) => s === 'idea').length
  const drafts = stages.filter((s) => s === 'draft').length
  return { ideas, drafts, posts: stages.length - ideas - drafts }
}
