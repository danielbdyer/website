// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState, type KeyboardEvent } from 'react'
import type { List } from '../types'
import { useStore } from '../store'
import { dayDate, toISODate, weekStart } from '../week'
import { laneBlocks } from '../social'
import { ConfirmPill } from './social/ConfirmPill'
import { IdeaModal } from './social/IdeaModal'
import { IconChevron } from './social/icons'
import { Lane } from './social/Lane'
import { WeekRow } from './social/WeekRow'
import { rangeLabel, todayISO } from './social/shared'

/** The month ahead: this week and the four after it. */
const WEEKS_AHEAD = 5

type LaneStage = 'idea' | 'draft'

/** On phones, the tabs that choose which lane shows. */
function LaneTabs({ laneTab, setLaneTab, ideas, drafts }: { laneTab: LaneStage; setLaneTab: (stage: LaneStage) => void; ideas: number; drafts: number }) {
  return (
    <div className="social-lane-tabs" role="tablist" aria-label="Ideas or drafts">
      <button role="tab" aria-selected={laneTab === 'idea'} onClick={() => setLaneTab('idea')}>
        Ideas <span className="lane-count">{ideas}</span>
      </button>
      <button role="tab" aria-selected={laneTab === 'draft'} onClick={() => setLaneTab('draft')}>
        Drafts <span className="lane-count">{drafts}</span>
      </button>
    </div>
  )
}

/** The key to the colours of the three stages on the calendar. */
function Legend() {
  return (
    <span className="social-legend" aria-hidden="true">
      <span>
        <i className="idea" />
        Idea
      </span>
      <span>
        <i className="draft" />
        Draft
      </span>
      <span>
        <i className="scheduled" />
        Scheduled
      </span>
    </span>
  )
}

/** The calendar's bar: week navigation, the posts to confirm, the legend, and the week or month switch. */
function CalendarBar({ list, week, count, setWeek }: { list: List; week: string; count: number; setWeek: (week: string) => void }) {
  const view = list.calendar ?? 'month'
  const thisWeek = weekStart()
  const shift = (n: number) => setWeek(toISODate(dayDate(week, n)))
  const setView = (to: 'week' | 'month') => useStore.getState().setCalendarView(list.id, to)
  return (
    <div className="social-cal-bar">
      <button className="week-nav" aria-label="Previous week" onClick={() => shift(-7)}>
        <IconChevron dir="left" />
      </button>
      <span className="social-range">{rangeLabel(week, count * 7)}</span>
      <button className="week-nav" aria-label="Next week" onClick={() => shift(7)}>
        <IconChevron dir="right" />
      </button>
      {week !== thisWeek && (
        <button className="ghost-btn subtle social-today" onClick={() => setWeek(thisWeek)}>
          This week
        </button>
      )}
      <ConfirmPill list={list} />
      <Legend />
      <div className="social-seg" role="group" aria-label="How much of the calendar to show">
        <button aria-pressed={view === 'week'} onClick={() => setView('week')}>
          Week
        </button>
        <button aria-pressed={view === 'month'} onClick={() => setView('month')}>
          Month
        </button>
      </div>
    </div>
  )
}

/** "This week", "Next week", or the week's date range. */
function weekLabel(start: string): string {
  const thisWeek = weekStart()
  if (start === thisWeek) return 'This week'
  return start === toISODate(dayDate(thisWeek, 7)) ? 'Next week' : rangeLabel(start, 7)
}

/** ⌘↩ / Ctrl+Enter on an idea or post opens it, the same as its open button. Returns the id to open. */
function openShortcutTarget(e: KeyboardEvent<HTMLDivElement>): string | undefined {
  if (!(e.metaKey || e.ctrlKey) || e.key !== 'Enter') return undefined
  const li = (e.target as HTMLElement).closest<HTMLElement>('.block[data-ref]')
  if (!li?.dataset.ref) return undefined
  const ref = JSON.parse(li.dataset.ref) as { id: string; parentId?: string }
  return ref.parentId ? undefined : ref.id
}

/**
 * The Ideas and Drafts lanes at the top, the weeks ahead below. A block's stage and its day are
 * independent: an idea can be on a day and still show in its lane, and a card dragged from the
 * calendar into a lane keeps its notes.
 */
export function SocialBody({ list }: { list: List }) {
  const [week, setWeek] = useState(() => weekStart())
  const [openId, setOpenId] = useState<string | null>(null)
  // Phones show one lane at a time.
  const [laneTab, setLaneTab] = useState<LaneStage>('idea')
  const today = todayISO()
  const count = (list.calendar ?? 'month') === 'month' ? WEEKS_AHEAD : 1
  const starts = Array.from({ length: count }, (_, i) => toISODate(dayDate(week, i * 7)))
  const ideas = laneBlocks(list, 'idea')
  const drafts = laneBlocks(list, 'draft')
  const hasTargets = (list.tags ?? []).length > 0

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const id = openShortcutTarget(e)
    if (!id) return
    e.preventDefault()
    setOpenId(id)
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- catches ⌘↩ from the editable rows inside it; the div itself takes no input
    <div className="social" onKeyDown={onKeyDown}>
      <LaneTabs laneTab={laneTab} setLaneTab={setLaneTab} ideas={ideas.length} drafts={drafts.length} />
      <div className="social-lanes">
        <Lane list={list} stage="idea" rows={ideas} onOpen={setOpenId} off={laneTab !== 'idea'} />
        <Lane list={list} stage="draft" rows={drafts} onOpen={setOpenId} off={laneTab !== 'draft'} />
      </div>

      <section className="social-cal" aria-label="Calendar">
        <CalendarBar list={list} week={week} count={count} setWeek={setWeek} />
        <div className="social-dow" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{dayDate(week, i).toLocaleDateString(undefined, { weekday: 'short' })}</span>
          ))}
          <span className="gutter-label">{hasTargets ? 'Per week' : ''}</span>
        </div>
        {starts.map((start) => (
          <WeekRow key={start} list={list} start={start} today={today} label={weekLabel(start)} onOpen={setOpenId} />
        ))}
      </section>
      {openId && <IdeaModal list={list} id={openId} week={week} onClose={() => setOpenId(null)} />}
    </div>
  )
}
