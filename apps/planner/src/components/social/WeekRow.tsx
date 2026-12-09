// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { MouseEvent } from 'react'
import type { List } from '../../types'
import { dayDate, parseISODate, toISODate } from '../../week'
import { AddBlock, BlockItem } from '../BlockItem'
import { DropLine, useTodoDrop } from '../TodoSection'
import { STATUS_FIELD, stateOf, weekTally } from '../../social'
import { PostMeta } from './PostMeta'
import { NONE, keepStage, rangeLabel, type ScheduleLoc } from './shared'

/** A click on an empty part of a day focuses the input for a new post. */
function focusNewPost(e: MouseEvent<HTMLDivElement>) {
  const target = e.target as HTMLElement
  if (target.closest('.block, button, input, label, [contenteditable="true"]')) return
  e.currentTarget.querySelector<HTMLInputElement>('.add-input')?.focus()
}

/** A day's posts as cards. Lane rows and other days' posts can be dropped on it. */
function DayCell({ list, date, today, first, onOpen }: { list: List; date: string; today: string; first: boolean; onOpen: (id: string) => void }) {
  const loc: ScheduleLoc = { kind: 'schedule', listId: list.id, date }
  const posts = list.schedule?.[date] ?? NONE
  const { over, slot, dropProps } = useTodoDrop(loc, false, { patch: keepStage })
  const d = parseISODate(date)
  const past = date < today
  const weekend = d.getDay() === 0 || d.getDay() === 6
  const cls = [
    'social-day',
    date === today && 'today',
    past && 'past',
    weekend && 'weekend',
    first && 'first',
    posts.length === 0 && 'empty',
    over && 'drag-over',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={cls} data-date={date} {...dropProps}>
      <div className="social-day-head">
        <span className="social-day-name">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
        <span className="social-day-num">{d.getDate()}</span>
        {d.getDate() === 1 && <span className="social-day-month">{d.toLocaleDateString(undefined, { month: 'long' })}</span>}
      </div>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a shortcut for the pointer: the input it focuses is reached by keyboard directly */}
      <div className="social-day-body" onClick={focusNewPost}>
        <ul className="todos social-posts">
          {posts.map((b) => (
            <BlockItem
              key={b.id}
              block={b}
              siblings={posts}
              loc={loc}
              hideChildren
              grabAnywhere
              className={'post ' + stateOf(b, date, today)}
              footer={<PostMeta list={list} loc={loc} block={b} showStage onOpen={() => onOpen(b.id)} />}
            />
          ))}
        </ul>
        {/* A post added on a day is scheduled; one added on a past day is posted. */}
        <AddBlock loc={loc} defaultType="bullet" placeholder="+ Post" extra={{ fields: { [STATUS_FIELD]: past ? 'posted' : 'scheduled' } }} />
      </div>
      <DropLine slot={slot} />
    </div>
  )
}

/** A week's seven days, and beside them each platform's count for the week against its target. */
export function WeekRow({ list, start, today, label, onOpen }: { list: List; start: string; today: string; label: string; onOpen: (id: string) => void }) {
  const tally = weekTally(list, start, today)
  const range = rangeLabel(start, 7)
  return (
    <div className="social-week">
      <div className="social-week-label">
        <h3 className="social-title">{label}</h3>
        {label !== range && <span className="social-week-range">{range}</span>}
      </div>
      {Array.from({ length: 7 }, (_, i) => {
        const date = toISODate(dayDate(start, i))
        return <DayCell key={date} list={list} date={date} today={today} first={i === 0} onOpen={onOpen} />
      })}
      <div className="social-gutter">
        {tally.map(({ tag, count, met }) => (
          <span
            key={tag.id}
            className="social-tally"
            title={`${tag.name}: ${count} scheduled or posted this week${tag.target ? `, aiming for ${tag.target}` : ''}`}
          >
            <i className={met ? 'met' : undefined} style={{ color: tag.color }} aria-hidden="true" />
            {tag.name} {count}
            {tag.target ? ` of ${tag.target}` : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
