// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Block, List } from '../../types'
import { useStore, type BlockRef, type Loc } from '../../store'
import { dayDate, toISODate } from '../../week'
import { multilineText } from '../../text'
import { AddBlock, BlockItem } from '../BlockItem'
import { TitleEditor } from '../TitleEditor'
import { Modal } from '../Modal'
import { STAGE_LABEL, stageOf, withStage } from '../../social'
import { PostMeta } from './PostMeta'
import { findPost, fmtLong, keepStage, todayISO } from './shared'

/** The post as plain text to copy elsewhere: its text, then each note on its own line. */
const postText = (block: Block): string =>
  [multilineText(block.text), ...(block.children ?? []).map((c) => multilineText(c.text))].filter(Boolean).join('\n\n')

/** Copies the post and its notes to the clipboard, for pasting into the platform it is going out on. */
function CopyPost({ block }: { block: Block }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="ghost-btn subtle idea-copy"
      title="Copy the post and its notes as text"
      onClick={() => {
        void navigator.clipboard.writeText(postText(block)).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** The block's notes, which are its child blocks, with an input for a new one. */
function IdeaNotes({ block, loc }: { block: Block; loc: Loc }) {
  const children = block.children ?? []
  return (
    <section className="idea-notes">
      <h3 className="social-title">Notes</h3>
      <ul className="todos">
        {children.map((c) => (
          <BlockItem key={c.id} block={c} siblings={children} loc={loc} parentId={block.id} />
        ))}
      </ul>
      <AddBlock
        loc={loc}
        parentId={block.id}
        defaultType="text"
        placeholder={children.length > 0 ? '+ Add a line' : 'Think it through: the angle, the hook, a draft, links…'}
      />
    </section>
  )
}

/** The modal's footer: the week's days, a date input and, for a post on a day, a button that takes it off the calendar. */
function IdeaDays({ list, me, week, date }: { list: List; me: BlockRef; week: string; date: string | undefined }) {
  const today = todayISO()
  const days = Array.from({ length: 7 }, (_, i) => dayDate(week, i))
  const schedule = (to: string) => {
    if (to !== date) useStore.getState().moveMany([me], { kind: 'schedule', listId: list.id, date: to }, undefined, undefined, keepStage)
  }
  const unschedule = () =>
    useStore.getState().moveMany([me], { kind: 'list', listId: list.id }, undefined, undefined, (b) => withStage(b, stageOf(b, false)))

  return (
    <footer className="idea-foot">
      <span className="idea-foot-label">{date ? 'Move to' : 'Put on'}</span>
      <div className="idea-days" role="group" aria-label="Days this week">
        {days.map((d) => {
          const iso = toISODate(d)
          return (
            <button
              key={iso}
              className={'idea-day' + (iso === date ? ' sel' : '') + (iso === today ? ' today' : '')}
              aria-pressed={iso === date}
              onClick={() => schedule(iso)}
            >
              {d.toLocaleDateString(undefined, { weekday: 'short' })}
              <b>{d.getDate()}</b>
            </button>
          )
        })}
      </div>
      <input type="date" className="idea-date" aria-label="Another date" value={date ?? ''} onChange={(e) => e.target.value && schedule(e.target.value)} />
      {date && (
        <button className="ghost-btn subtle idea-unschedule" title="Back to the lanes, as an idea or a draft" onClick={unschedule}>
          Take off the calendar
        </button>
      )}
    </footer>
  )
}

/**
 * A modal for one idea or post: its text as a title, its platforms and stage, its notes as blocks,
 * and the week's days to put it on. The notes are the block's child blocks, so they move with it
 * when it moves to a day.
 */
export function IdeaModal({ list, id, week, onClose }: { list: List; id: string; week: string; onClose: () => void }) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const found = findPost(list, id)

  // Escape closes the modal, unless a picker inside it is open; then Escape closes the picker.
  const noPickerOpen = () => !document.querySelector('.idea-modal .tag-pop, .idea-modal .resched-pop')

  // On open, focus the input for a new note.
  const focusNotes = () => bodyRef.current?.querySelector<HTMLInputElement>('.add-input')?.focus()
  useEffect(() => {
    focusNotes()
  }, [id])

  if (!found) return null
  const { block, loc, date: scheduledDate } = found
  const stage = stageOf(block, loc.kind === 'schedule')
  const me: BlockRef = { id: block.id, loc }

  return createPortal(
    <Modal className="modal-overlay idea-overlay" label={scheduledDate ? 'Post' : 'Idea'} onClose={onClose} canDismiss={noPickerOpen} press="mousedown">
      <div className="modal idea-modal">
        <header className="idea-head">
          <span className="eyebrow">
            {STAGE_LABEL[stage]}
            {scheduledDate ? ` · ${fmtLong(scheduledDate)}` : ''}
          </span>
          <CopyPost block={block} />
          <button className="remove idea-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="idea-body" ref={bodyRef}>
          <TitleEditor
            html={block.text}
            onChange={(html) => useStore.getState().updateBlock(loc, block.id, { text: html })}
            onEnter={focusNotes}
          />
          <PostMeta list={list} loc={loc} block={block} showStage />
          <IdeaNotes block={block} loc={loc} />
        </div>
        <IdeaDays list={list} me={me} week={week} date={scheduledDate} />
      </div>
    </Modal>,
    document.body,
  )
}
