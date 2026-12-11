// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { AppData, Block, DayKey, List, Week } from './types'
import { DAY_KEYS } from './types'
import type { Loc, View } from './store'
import { plainText } from './text'
import { formatWeekRange, formatWeekShort, parseISODate } from './week'

/**
 * The ⌘K index: everything in the planner as flat rows a person can type
 * towards. Built from the whole document each time the palette opens; the
 * document is small enough that this stays instant.
 */

export type EntryIcon = 'todo' | 'text' | 'page' | 'journal' | 'board' | 'gantt' | 'social' | 'source' | 'week' | 'task' | 'cmd'

export interface Entry {
  id: string
  kind: 'block' | 'page' | 'week' | 'task' | 'command'
  /** What the row shows. */
  title: string
  /** Where it lives, e.g. "Tuesday · this week". */
  where: string
  /** Results are grouped under this. */
  section: string
  /** Searchable text that isn't shown (board card fields). */
  extra?: string
  /** Newer and nearer things win ties. */
  weight: number
  icon: EntryIcon
  done?: boolean
  view?: View
  blockId?: string
  /** Live blocks only: where the block lives, for expanding a collapsed toggle above it. */
  loc?: Loc
  /** Enclosing blocks, nearest first: opened on the way in, or scrolled to if the block itself is hidden. */
  ancestors?: { id: string; parentId?: string; collapsed: boolean }[]
  command?: string
}

export interface Group {
  section: string
  entries: Entry[]
}

const DAY_LABEL: Record<DayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  weekend: 'Weekend',
  notes: 'Notes',
}

const KIND_LABEL: Record<NonNullable<List['kind']>, string> = {
  list: 'Page',
  doc: 'Page',
  journal: 'Journal',
  board: 'Board',
  gantt: 'Gantt',
  social: 'Social',
  source: 'Source',
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

function shortDate(iso: string): string {
  const d = parseISODate(iso)
  const thisYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(thisYear ? {} : { year: 'numeric' }) })
}

type Ancestors = NonNullable<Entry['ancestors']>

/** Where a block's row says it lives, the section it is grouped under, its weight and where choosing it goes. */
type Place = Pick<Entry, 'where' | 'section' | 'weight' | 'view'>

/** Every block at any depth, in reading order, each with the chain of blocks above it. */
const withAncestors = (blocks: Block[], ancestors: Ancestors = []): { block: Block; ancestors: Ancestors }[] =>
  blocks.flatMap((block) => [
    { block, ancestors },
    ...withAncestors(block.children ?? [], [
      { id: block.id, parentId: ancestors[0]?.id, collapsed: block.type === 'toggle' && !!block.collapsed },
      ...ancestors,
    ]),
  ])

/** The row for a block, or none when it has no text to find it by. A board card's fields are found too. */
const blockEntry = (block: Block, ancestors: Ancestors, place: Place, loc?: Loc): Entry[] => {
  const title = plainText(block.text)
  const extra = Object.values(block.fields ?? {})
    .flatMap((value) => plainText(value) || [])
    .join(' ')
  if (!title && !extra) return []
  return [
    {
      id: `b:${block.id}`,
      kind: 'block',
      title: title || '(untitled card)',
      icon: block.type === 'todo' ? 'todo' : 'text',
      done: block.type === 'todo' ? block.done : undefined,
      blockId: block.id,
      extra: extra || undefined,
      loc,
      ancestors,
      ...place,
    },
  ]
}

const blockEntries = (blocks: Block[], place: Place, loc?: Loc): Entry[] =>
  withAncestors(blocks).flatMap(({ block, ancestors }) => blockEntry(block, ancestors, place, loc))

const GO_TO_WEEK: Entry = { id: 'cmd:week', kind: 'command', command: 'week', title: 'Go to this week', where: '', section: 'Commands', weight: 95, icon: 'cmd' }
const REVIEW_LAST_WEEK: Entry = { id: 'cmd:review', kind: 'command', command: 'review', title: 'Review last week', where: '', section: 'Commands', weight: 94, icon: 'cmd' }
const THEMES: Entry[] = [
  { id: 'cmd:light', kind: 'command', command: 'theme:light', title: 'Theme: light', where: '', section: 'Commands', weight: 90, icon: 'cmd' },
  { id: 'cmd:dark', kind: 'command', command: 'theme:dark', title: 'Theme: dark', where: '', section: 'Commands', weight: 90, icon: 'cmd' },
  { id: 'cmd:auto', kind: 'command', command: 'theme:system', title: 'Theme: match the system', where: '', section: 'Commands', weight: 89, icon: 'cmd' },
]

/** The commands: reviewing last week is offered once there is a last week. */
const commandEntries = (data: AppData): Entry[] => [GO_TO_WEEK, ...(data.archive.length > 0 ? [REVIEW_LAST_WEEK] : []), ...THEMES]

const pageEntry = (list: List, folders: AppData['folders']): Entry => {
  const kind = list.kind ?? 'doc'
  const folder = list.folderId ? folders.find((f) => f.id === list.folderId)?.name : undefined
  return {
    id: `p:${list.id}`,
    kind: 'page',
    title: list.name,
    where: folder ? `${KIND_LABEL[kind]} · ${folder}` : KIND_LABEL[kind],
    section: 'Pages',
    weight: 85,
    icon: kind === 'doc' || kind === 'list' ? 'page' : kind,
    view: { name: 'list', listId: list.id },
  }
}

/** A past week as a place to go; the nearer the week, the heavier. */
const weekEntry = (week: Week, i: number): Entry => ({
  id: `w:${week.id}`,
  kind: 'week',
  title: `Week of ${formatWeekShort(week.start)}`,
  where: formatWeekRange(week.start),
  section: 'Past weeks',
  weight: 70 - i,
  icon: 'week',
  view: { name: 'archive', weekId: week.id },
})

const thisWeekEntries = (week: Week): Entry[] =>
  DAY_KEYS.flatMap((day) =>
    blockEntries(
      week.days[day],
      { where: `${DAY_LABEL[day]} · this week`, section: 'This week', weight: 100, view: { name: 'week' } },
      { kind: 'day', day },
    ),
  )

/** A Gantt page's named tasks, with the dates they run. */
const taskEntries = (list: List, view: View): Entry[] =>
  (list.tasks ?? []).flatMap((t): Entry[] =>
    t.name.trim()
      ? [
          {
            id: `t:${t.id}`,
            kind: 'task',
            title: t.name,
            where: `${list.name} · ${shortDate(t.start)} – ${shortDate(t.end)}`,
            section: list.name,
            weight: 80,
            icon: 'task',
            view,
          },
        ]
      : [],
  )

/** What lives on a page, grouped under the page's name: a journal's entries, a board's cards, a Gantt
 *  page's tasks, a social page's posts by day, and the blocks on the page itself (the notes under a Gantt
 *  or social page, and a source's parts). */
const pageContents = (list: List): Entry[] => {
  const view: View = { name: 'list', listId: list.id }
  const on = (where: string): Place => ({ where, section: list.name, weight: 80, view })
  const items = () => blockEntries(list.items, on(list.name), { kind: 'list', listId: list.id })
  switch (list.kind ?? 'doc') {
    case 'journal': {
      return (list.entries ?? []).flatMap((e) =>
        blockEntries(e.blocks, on(`${list.name} · ${shortDate(e.date)}`), { kind: 'entry', listId: list.id, entryId: e.id }),
      )
    }
    case 'board': {
      return (list.columns ?? []).flatMap((c) =>
        blockEntries(c.blocks, on(`${list.name} · ${c.name}`), { kind: 'column', listId: list.id, columnId: c.id }),
      )
    }
    case 'gantt': {
      return [...taskEntries(list, view), ...items()]
    }
    case 'social': {
      const posts = Object.entries(list.schedule ?? {}).flatMap(([slot, blocks]) =>
        blockEntries(blocks, on(`${list.name} · ${ISO.test(slot) ? shortDate(slot) : slot}`)),
      )
      return [...posts, ...items()]
    }
    case 'list':
    case 'doc':
    case 'source': {
      return items()
    }
  }
}

/** A past week's blocks; the nearer the week, the heavier. */
const pastWeekEntries = (week: Week, i: number): Entry[] => {
  const label = `Week of ${formatWeekShort(week.start)}`
  return DAY_KEYS.flatMap((day) =>
    blockEntries(week.days[day], {
      where: `${DAY_LABEL[day]} · ${label}`,
      section: 'Past weeks',
      weight: 60 - i,
      view: { name: 'archive', weekId: week.id },
    }),
  )
}

/** Commands and places first, since they are what an empty query shows; then this week's blocks, what
 *  lives on pages, and archived weeks, newest first. */
export function buildIndex(data: AppData): Entry[] {
  return [
    ...commandEntries(data),
    ...data.lists.map((list) => pageEntry(list, data.folders)),
    ...data.archive.map((week, i) => weekEntry(week, i)),
    ...thisWeekEntries(data.week),
    ...data.lists.flatMap((list) => pageContents(list)),
    ...data.archive.flatMap((week, i) => pastWeekEntries(week, i)),
  ]
}

const MAX_RESULTS = 60

const createPage = (query: string): Entry => ({
  id: 'cmd:create',
  kind: 'command',
  command: 'create-page',
  title: `Create page “${query.trim()}”`,
  where: 'New page',
  section: 'Commands',
  weight: 0,
  icon: 'cmd',
})

/** The entries a query matches, best first, with nearer things first among equals. */
const matchesOf = (entries: Entry[], q: string, tokens: string[]): Entry[] =>
  entries
    .flatMap((e) => {
      const s = score(e, q, tokens)
      return s > 0 ? [{ e, score: s }] : []
    })
    .toSorted((a, b) => b.score - a.score || b.e.weight - a.e.weight)
    .slice(0, MAX_RESULTS)
    .map((h) => h.e)

/** The rows for a query. Nothing typed shows places to go, not everything ever written. A query that
 *  names no page also offers to create one. */
const hitsFor = (entries: Entry[], query: string, pageNames: string[]): Entry[] => {
  const q = query.trim().toLowerCase()
  const tokens = q.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return entries.filter((e) => e.kind !== 'block' && e.kind !== 'task').slice(0, 24)
  const named = pageNames.some((n) => n.toLowerCase() === q)
  return [...matchesOf(entries, q, tokens), ...(named ? [] : [createPage(query)])]
}

/** Groups rows by section, in order of each section's first row. */
const groupBySection = (hits: Entry[]): Group[] =>
  hits.reduce<Group[]>(
    (groups, e) =>
      groups.some((g) => g.section === e.section)
        ? groups.map((g) => (g.section === e.section ? { ...g, entries: [...g.entries, e] } : g))
        : [...groups, { section: e.section, entries: [e] }],
    [],
  )

/** Rows for a query, grouped by section in order of their best match. */
export function search(entries: Entry[], query: string, pageNames: string[]): Group[] {
  return groupBySection(hitsFor(entries, query, pageNames))
}

/** 3 for a token in the title, 1 for one only in where it lives or its fields, 0 when it is in neither. */
const tokenScore = (title: string, rest: string, token: string): number => {
  if (title.includes(token)) return 3
  return rest.includes(token) ? 1 : 0
}

/** A small nudge for the phrase itself, so recency (weight) still decides between near-equal hits. */
const phraseScore = (title: string, q: string): number => {
  if (title.startsWith(q)) return 1.5
  return title.includes(q) ? 1 : 0
}

/** 0 when a token is missing; otherwise higher for matches in the title, at its start, and on open items. */
function score(e: Entry, q: string, tokens: string[]): number {
  const title = e.title.toLowerCase()
  const rest = `${e.where} ${e.extra ?? ''}`.toLowerCase()
  const each = tokens.map((t) => tokenScore(title, rest, t))
  if (each.includes(0)) return 0
  return each.reduce((total, n) => total + n, 0) + phraseScore(title, q) + (e.done === false ? 0.5 : 0)
}
