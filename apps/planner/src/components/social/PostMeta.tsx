// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useRef, useState } from 'react'
import type { Block, BoardTag, List } from '../../types'
import { useStore, type BlockRef, type Loc } from '../../store'
import { dayDate, parseISODate, toISODate } from '../../week'
import { TagPicker, tagChipStyle } from '../BoardView'
import { useDismiss } from '../dismiss'
import {
  PLATFORMS_FIELD,
  STAGE_LABEL,
  STATUS_FIELD,
  needsConfirmation,
  nextDayWithRoom,
  nextStage,
  platformIds,
  stageOf,
  stageOfState,
  stateOf,
  withStage,
  type PostState,
  type Stage,
} from '../../social'
import { IconAgain, IconCheck, IconDay, IconOpen } from './icons'
import { fmt, fmtDay, fmtLong, keepStage, todayISO, type ScheduleLoc } from './shared'

type SetFields = (patch: Record<string, string>) => void

/** The choices for a post that did not go out: the near days, the next day with room, any date, or a lane. */
function ReschedulePop({ list, loc, block, onClose }: { list: List; loc: ScheduleLoc; block: Block; onClose: () => void }) {
  const today = todayISO()
  const tomorrow = toISODate(dayDate(today, 1))
  const room = nextDayWithRoom(list, block, today, today)
  const me: BlockRef = { id: block.id, loc }
  const moveTo = (date: string) => {
    useStore.getState().moveMany([me], { kind: 'schedule', listId: list.id, date }, undefined, undefined, keepStage)
    onClose()
  }
  const toLane = (stage: 'idea' | 'draft') => {
    useStore.getState().moveMany([me], { kind: 'list', listId: list.id }, undefined, undefined, (b) => withStage(b, stage))
    onClose()
  }
  const options = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: tomorrow },
    ...(room !== today && room !== tomorrow ? [{ label: 'Next day with room', date: room }] : []),
  ]
  return (
    <div className="resched-pop" role="menu" aria-label="Move to">
      <div className="pop-head">Move to</div>
      {options.map((o) => (
        <button key={o.date} className="pop-item" role="menuitem" onClick={() => moveTo(o.date)}>
          <span>{o.label}</span>
          <span className="when">{fmtDay(o.date)}</span>
        </button>
      ))}
      <label className="pop-item pop-date">
        <span>Pick a date…</span>
        <input type="date" className="idea-date" aria-label="Another date" min={today} onChange={(e) => e.target.value && moveTo(e.target.value)} />
      </label>
      <hr className="pop-rule" />
      <button className="pop-item" role="menuitem" onClick={() => toLane('draft')}>
        Back to Drafts
      </button>
      <button className="pop-item" role="menuitem" onClick={() => toLane('idea')}>
        Back to Ideas
      </button>
    </div>
  )
}

/** The platforms a post is for, as chips, or a placeholder; a click opens the platform picker. */
function PlatformsButton({ chosen, onClick }: { chosen: BoardTag[]; onClick: () => void }) {
  return (
    <button className="tags-value post-tags" title="Platforms" onClick={onClick}>
      {chosen.length > 0 ? (
        chosen.map((t) => (
          <span key={t.id} className="tag-chip" style={tagChipStyle(t.color)}>
            {t.name}
          </span>
        ))
      ) : (
        <span className="cf-placeholder">+ Platform</span>
      )}
    </button>
  )
}

/** The post's stage as a button; a click moves it to the next stage. */
function StageButton({ state, stage, onCalendar, setFields }: { state: PostState; stage: Stage; onCalendar: boolean; setFields: SetFields }) {
  return (
    <button
      className={'post-status ' + state}
      title={onCalendar ? 'Change status' : 'Idea or draft'}
      onClick={() => setFields({ [STATUS_FIELD]: nextStage(stage, onCalendar) })}
    >
      <span className="post-status-dot" aria-hidden="true" />
      {STAGE_LABEL[stage]}
    </button>
  )
}

/** In a lane, the day a block is on. */
function PostDay({ date, state }: { date: string; state: PostState }) {
  return (
    <span
      className={'post-day' + (state === 'lapsed' ? ' past' : '')}
      title={state === 'lapsed' ? `On ${fmtLong(date)}, which has passed: did it go out?` : `On ${fmtLong(date)}`}
    >
      <IconDay />
      {fmt(parseISODate(date))}
    </span>
  )
}

/** Opens the idea in a modal; shows how many notes it has. */
function OpenButton({ block, onOpen }: { block: Block; onOpen: () => void }) {
  const notes = block.children?.length ?? 0
  return (
    <button
      className={'post-open' + (notes > 0 ? ' has-notes' : '')}
      title="Open to think it through (⌘↩) · drag the card to a day, or between the lanes"
      aria-label="Open"
      onClick={onOpen}
    >
      {notes > 0 ? (
        <span className="post-notes">
          {notes} {notes === 1 ? 'note' : 'notes'}
        </span>
      ) : null}
      <IconOpen />
    </button>
  )
}

/** For a post whose day has passed: asks whether it went out, with buttons to mark it posted or move it. */
function PostConfirm({
  list,
  loc,
  block,
  state,
  setFields,
}: {
  list: List
  loc: ScheduleLoc
  block: Block
  state: PostState
  setFields: SetFields
}) {
  const [resched, setResched] = useState(false)
  const confirmRef = useRef<HTMLDivElement>(null)
  useDismiss(confirmRef, resched, () => setResched(false))
  return (
    <div className="post-ask" ref={confirmRef}>
      <span className={'post-status ' + state} title={state === 'lapsed' ? 'Still a draft, and its day has passed' : 'Scheduled, and its day has passed'}>
        <span className="post-status-dot" aria-hidden="true" />
        {state === 'lapsed' ? 'Draft · did it go out?' : 'Did it go out?'}
      </span>
      <span className="post-acts">
        <button className="post-act ok" aria-label="Yes, mark as posted" title="Yes, it went out" onClick={() => setFields({ [STATUS_FIELD]: 'posted' })}>
          <IconCheck />
        </button>
        <button
          className="post-act"
          aria-label="No, move it"
          title="No, move it to another day or back to a lane"
          aria-expanded={resched}
          onClick={() => setResched((o) => !o)}
        >
          <IconAgain />
        </button>
      </span>
      {resched && <ReschedulePop list={list} loc={loc} block={block} onClose={() => setResched(false)} />}
    </div>
  )
}

/**
 * The platforms an idea or post is for, its stage, and (in a lane) the day it is on. A post whose
 * day has passed asks whether it went out instead of showing a status.
 */
export function PostMeta({
  list,
  loc,
  block,
  showStage = false,
  showDay = false,
  onOpen,
}: {
  list: List
  loc: Loc
  block: Block
  /** Show the stage as a button that moves it to the next stage. The lanes leave it out, because the lane shows the stage. */
  showStage?: boolean
  /** In a lane: show the day this block is on, if any. */
  showDay?: boolean
  /** Opens the idea in a modal; the button shows how many notes it has. */
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const tags = list.tags ?? []
  const ids = platformIds(block)
  const chosen = ids.flatMap((id) => {
    const tag = tags.find((t) => t.id === id)
    return tag ? [tag] : []
  })
  const onCalendar = loc.kind === 'schedule'
  const state: PostState = loc.kind === 'schedule' ? stateOf(block, loc.date, todayISO()) : stageOf(block, false)
  const stage: Stage = stageOfState(state)
  const setFields: SetFields = (patch) => useStore.getState().updateBlock(loc, block.id, { fields: { ...block.fields, ...patch } })
  const toggle = (tagId: string) => {
    const next = ids.includes(tagId) ? ids.filter((i) => i !== tagId) : [...ids, tagId]
    setFields({ [PLATFORMS_FIELD]: next.join(',') })
  }

  return (
    <>
      <div className="post-meta tags-field">
        <PlatformsButton chosen={chosen} onClick={() => setOpen((o) => !o)} />
        {showStage && !needsConfirmation(state) && <StageButton state={state} stage={stage} onCalendar={onCalendar} setFields={setFields} />}
        {showDay && loc.kind === 'schedule' && <PostDay date={loc.date} state={state} />}
        {onOpen && <OpenButton block={block} onOpen={onOpen} />}
        {open && <TagPicker listId={list.id} selected={ids} onToggle={toggle} onClose={() => setOpen(false)} withTargets />}
      </div>
      {needsConfirmation(state) && loc.kind === 'schedule' && <PostConfirm list={list} loc={loc} block={block} state={state} setFields={setFields} />}
    </>
  )
}
