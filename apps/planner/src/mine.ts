// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { AppData, Block, DayKey, List, Week } from './types'
import { DAY_KEYS } from './types'
import { plainText } from './text'
import { goals as goalsOf } from './goals'
import { formatMinutes } from './capacity'
import { dayDate, formatWeekShort, parseISODate, toISODate } from './week'
import { scheduledPosts } from './social'

/**
 * Finds things to post about in the planner: to-dos finished this week and in the weeks before,
 * journal lines, and goals with progress. Each becomes a candidate that a social page can file as an
 * idea, with a note on where it came from.
 */

/** The field on a filed idea that holds the id of what it was mined from, so a later pass skips it. */
export const SOURCE_FIELD = 'source'

export type SourceKind = 'todo' | 'journal' | 'goal'

export interface Candidate {
  /** The source block's id, or the goal's id. */
  id: string
  kind: SourceKind
  /** The source's text, as plain text. */
  text: string
  /** Where it came from, short, for a listing: "Tuesday, done, 2h, goal Sync, week of Sep 21". */
  source: string
  /** The note kept under the filed idea, saying where it came from. */
  note: string
  /** Further lines worth keeping under the idea: the to-do's own notes, or a goal's finished items. */
  lines: string[]
  /** Higher is more worth a post. */
  score: number
  /** Long-form material (a journal line, a goal) rather than one finished task. */
  longForm: boolean
}

const DAY_NAME: Record<DayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  weekend: 'the weekend',
  notes: 'Notes',
}

const MAX_LINES = 3

/** Block types with no text worth posting. */
const NON_TEXT_TYPES = new Set<string>(['image', 'table', 'rule', 'calendar'])

const textLines = (blocks: Block[] | undefined): string[] =>
  (blocks ?? []).flatMap((b) => {
    if (NON_TEXT_TYPES.has(b.type)) return []
    const text = plainText(b.text).trim()
    return text ? [text] : []
  })

interface FinishedTodo {
  block: Block
  day: DayKey
}

const finishedIn = (blocks: Block[], day: DayKey): FinishedTodo[] =>
  blocks.flatMap((b) => [
    ...(b.type === 'todo' && b.done && !b.eventId && !b.routineId ? [{ block: b, day }] : []),
    ...finishedIn(b.children ?? [], day),
  ])

/** Every finished to-do on a week, top level or nested, with its day. */
const finishedTodos = (week: Week): FinishedTodo[] => DAY_KEYS.flatMap((day) => finishedIn(week.days[day] ?? [], day))

/** Ids of the blocks and goals the page's ideas and posts were mined from. */
export function minedSources(list: List): Set<string> {
  const blocks = [...list.items, ...scheduledPosts(list).map((p) => p.block)]
  return new Set(
    blocks.flatMap((b) => {
      const source = b.fields?.[SOURCE_FIELD]
      return source ? [source] : []
    }),
  )
}

/** Score for a to-do's estimate: 2 for an hour or more, 1 for half an hour or more. */
function estimateScore(minutes: number): number {
  if (minutes >= 60) return 2
  return minutes >= 30 ? 1 : 0
}

/** Score for a journal line's age: 2 within a week, 1 within two weeks. */
function journalRecency(daysAgo: number): number {
  if (daysAgo <= 7) return 2
  return daysAgo <= 14 ? 1 : 0
}

/** The candidate for one finished to-do, or `undefined` when it has no text. */
function todoCandidate({ block, day }: FinishedTodo, recency: number, when: string, goalName: Map<string, string>): Candidate | undefined {
  const text = plainText(block.text).trim()
  if (!text) return undefined
  const goal = block.goalId ? goalName.get(block.goalId) : undefined
  const lines = textLines(block.children).slice(0, MAX_LINES)
  const minutes = block.minutes ?? 0
  const score = 1 + recency + (goal ? 3 : 0) + estimateScore(minutes) + lines.length + (text.length < 12 ? -2 : 0)
  const noteCount = lines.length === 1 ? '1 note' : `${lines.length} notes`
  const detail = [minutes ? formatMinutes(minutes) : '', goal ? `goal ${goal}` : '', lines.length > 0 ? noteCount : '']
    .filter(Boolean)
    .join(', ')
  return {
    id: block.id,
    kind: 'todo',
    text,
    source: `${DAY_NAME[day]}, done${detail ? `, ${detail}` : ''}, ${when}`,
    note: `Finished on ${DAY_NAME[day]}, ${when}${minutes ? `, ${formatMinutes(minutes)}` : ''}${goal ? `, for the goal ${goal}` : ''}.`,
    lines,
    score,
    longForm: false,
  }
}

/** Candidates from the finished to-dos of `weeks`, newest week first. */
function todoCandidates(weeks: Week[], used: Set<string>, goalName: Map<string, string>): Candidate[] {
  return weeks.flatMap((week, i) => {
    const recency = Math.max(0, 2 - i)
    const when = i === 0 ? 'this week' : `week of ${formatWeekShort(week.start)}`
    return finishedTodos(week).flatMap((todo) => {
      if (used.has(todo.block.id)) return []
      const candidate = todoCandidate(todo, recency, when, goalName)
      return candidate ? [candidate] : []
    })
  })
}

/** Candidates from journal entries dated from `windowStart` to `todayISO`; lines under 12 characters are left out. */
function journalCandidates(lists: List[], windowStart: string, todayISO: string, used: Set<string>): Candidate[] {
  const journals = lists.filter((list) => list.kind === 'journal')
  return journals.flatMap((list) =>
    (list.entries ?? [])
      .filter((entry) => entry.date >= windowStart && entry.date <= todayISO)
      .flatMap((entry) => {
        const daysAgo = Math.round((parseISODate(todayISO).getTime() - parseISODate(entry.date).getTime()) / 86_400_000)
        const recency = journalRecency(daysAgo)
        const when = parseISODate(entry.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        return entry.blocks.flatMap((b): Candidate[] => {
          if (used.has(b.id) || NON_TEXT_TYPES.has(b.type)) return []
          const text = plainText(b.text).trim()
          if (text.length < 12) return []
          return [
            {
              id: b.id,
              kind: 'journal',
              text,
              source: `${list.name}, ${when}`,
              note: `From your ${list.name} entry of ${when}.`,
              lines: [],
              score: 2 + recency + (text.length >= 60 ? 1 : 0),
              longForm: true,
            },
          ]
        })
      }),
  )
}

/** Candidates from goals with two or more items finished for them in `weeks`. */
function goalCandidates(weeks: Week[], used: Set<string>, goalName: Map<string, string>, since: string): Candidate[] {
  const finishedByWeek = weeks.map((week) => finishedTodos(week))
  return [...goalName].flatMap(([id, name]): Candidate[] => {
    if (used.has(id)) return []
    const forGoal = (todos: FinishedTodo[]) => todos.filter(({ block }) => block.goalId === id)
    const done = finishedByWeek.flatMap((todos) => forGoal(todos).map(({ block }) => plainText(block.text).trim()))
    if (done.length < 2) return []
    const thisWeek = forGoal(finishedByWeek[0] ?? []).length
    return [
      {
        id,
        kind: 'goal',
        text: name,
        source: `goal, ${done.length} finished ${since}`,
        note: `From the goal ${name}: ${done.length} items finished ${since}.`,
        lines: done.slice(0, MAX_LINES),
        score: 2 + Math.min(done.length, 5) + (thisWeek >= 2 ? 2 : 0),
        longForm: true,
      },
    ]
  })
}

/**
 * Candidates from this week and `weeks` archived weeks before it, highest score first. The score
 * goes up for serving a goal, a real estimate, notes underneath, and recency; a line too short to be
 * about anything scores lower. Anything in `used` (already mined) is left out.
 */
export function mineIdeas(data: AppData, opts: { weeks?: number; today?: Date; used?: Set<string> } = {}): Candidate[] {
  const back = Math.max(0, Math.min(12, Math.round(opts.weeks ?? 3)))
  const todayISO = toISODate(opts.today ?? new Date())
  const used = opts.used ?? new Set<string>()
  // Newest first, the way the archive keeps them.
  const weeks = [data.week, ...data.archive.slice(0, back)]
  const windowStart = toISODate(dayDate(data.week.start, -7 * back))
  const goalName = new Map(goalsOf(data).map((g) => [g.id, g.name]))
  const since = back ? `since ${formatWeekShort(windowStart)}` : 'this week'
  const candidates = [
    ...todoCandidates(weeks, used, goalName),
    ...journalCandidates(data.lists, windowStart, todayISO, used),
    ...goalCandidates(weeks, used, goalName, since),
  ]
  return candidates.toSorted((a, b) => b.score - a.score || a.text.localeCompare(b.text))
}
