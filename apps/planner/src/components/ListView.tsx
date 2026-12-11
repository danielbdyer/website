// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { MouseEvent } from 'react'
import { useStore } from '../store'
import type { List, PageKind } from '../types'
import { Cover } from './Cover'
import { TodoSection } from './TodoSection'
import { JournalBody } from './JournalView'
import { BoardBody } from './BoardView'
import { GanttBody, GanttNotes } from './GanttView'
import { SocialBody } from './SocialView'
import { DocToolbar } from './DocToolbar'
import { holdsGoal, isGoalsList, weekAlignment } from '../goals'
import { pageCounts } from '../social'
import { isEnter } from '../keys'
import { describeSource, partName } from '../source/source'
import { PointValues } from './outline/PointFields'
import { SourceBody } from './source/SourceBody'

const KIND_LABEL: Record<PageKind, string> = {
  list: 'Page',
  doc: 'Page',
  journal: 'Journal',
  board: 'Board',
  gantt: 'Gantt',
  social: 'Social',
  source: 'Source',
}

const countOf = (count: number, one: string) => `${count} ${count === 1 ? one : one + 's'}`

/** "5 ideas · 3 drafts · 18 posts": ideas and drafts wherever they sit, posts meant to go out. */
const socialMeta = (list: List): string => {
  const { ideas, drafts, posts } = pageCounts(list)
  return `${countOf(ideas, 'idea')} · ${countOf(drafts, 'draft')} · ${countOf(posts, 'post')}`
}

const isDocKind = (kind: PageKind) => kind === 'list' || kind === 'doc'

/** A page's calendar holds dated items too; they count with the rest. */
const datedBlocks = (list: List) => Object.values(list.schedule ?? {}).flat()

const openCount = (list: List) =>
  [...list.items, ...datedBlocks(list)].filter((b) => b.type === 'todo' && !b.done).length

const sum = (counts: readonly number[]) => counts.reduce((total, n) => total + n, 0)

/** What deleting a page takes with it: how many, and of what. */
const contentsOf = (list: List, kind: PageKind): readonly [number, string] => {
  switch (kind) {
    case 'journal': {
      return [(list.entries ?? []).length, 'entries']
    }
    case 'board': {
      return [sum((list.columns ?? []).map((c) => c.blocks.length)), 'cards']
    }
    case 'gantt': {
      return [(list.tasks ?? []).length, 'tasks']
    }
    case 'social': {
      return [sum(Object.values(list.schedule ?? {}).map((b) => b.length)), 'posts']
    }
    case 'list':
    case 'doc': {
      return [list.items.length + datedBlocks(list).length, 'items']
    }
    case 'source': {
      return [list.items.length, `${partName(list.source?.medium)}s`]
    }
  }
}

/** A click anywhere empty on a document page starts a new line. A drag that selected text is not
 *  that click, and neither is one that started on one line and ended on another. */
const writeOnEmptyClick = (e: MouseEvent<HTMLDivElement>) => {
  const target = e.target as HTMLElement
  if (target.closest('.block, .todos, button, input, [contenteditable="true"]')) return
  if (!globalThis.getSelection()?.isCollapsed) return
  e.currentTarget.querySelector<HTMLElement>('.add-input, .add-line')?.focus()
}

interface PageProps {
  list: List
  kind: PageKind
  isGoals: boolean
}

/** Says how the week lines up with the goals on a goals page, what a social page holds, what a
 *  source is, or how many to-dos are open. */
function PageMeta({ list, kind, isGoals }: PageProps) {
  const week = useStore((s) => s.data.week)
  if (kind === 'source')
    return list.source ? <span className="view-meta">{describeSource(list.source, list.items.length)}</span> : null
  const aligned = isGoals ? weekAlignment(week) : null
  if (aligned && aligned.total > 0)
    return (
      <span className="view-meta" title="To-dos on the week with a goal, over all of them">
        This week · {aligned.linked} of {aligned.total} items on a goal
      </span>
    )
  if (kind === 'social') return <span className="view-meta">{socialMeta(list)}</span>
  const open = openCount(list)
  return kind !== 'journal' && kind !== 'gantt' && open > 0 ? <span className="view-meta">{open} open</span> : null
}

function GoalsToggle({ list, isGoals }: { list: List; isGoals: boolean }) {
  return (
    <button
      className="ghost-btn subtle"
      title={
        isGoals
          ? 'Items elsewhere link to the Goal blocks on this page'
          : 'Let items link to the Goal blocks on this page, alongside any other goals page'
      }
      onClick={() => useStore.getState().setGoalsPage(list.id, !isGoals)}
    >
      {isGoals ? 'Stop using for goals' : 'Use for goals'}
    </button>
  )
}

function DeletePage({ list, kind }: { list: List; kind: PageKind }) {
  const remove = () => {
    const [count, what] = contentsOf(list, kind)
    if (confirm(`Delete “${list.name}” and its ${count} ${what}?`)) useStore.getState().deleteList(list.id)
  }
  return (
    <button className="ghost-btn subtle" onClick={remove}>
      Delete page
    </button>
  )
}

function PageTools({ list, kind, isGoals }: PageProps) {
  // A page with Goal blocks on it is a goals page because of them; the toggle is for pages without any.
  const hasGoals = isDocKind(kind) && holdsGoal(list.items)
  return (
    <div className="view-tools">
      <PageMeta list={list} kind={kind} isGoals={isGoals} />
      {isDocKind(kind) && !hasGoals && <GoalsToggle list={list} isGoals={isGoals} />}
      {list.coverHidden && (
        <button className="ghost-btn subtle" onClick={() => useStore.getState().setPageCoverHidden(list.id, false)}>
          Add cover
        </button>
      )}
      {kind === 'journal' && (
        <button className="primary-btn small" onClick={() => useStore.getState().addJournalEntry(list.id)}>
          New entry
        </button>
      )}
      <DeletePage list={list} kind={kind} />
    </div>
  )
}

/** The word above a page's title: Goals, the tag of a placed tree's top point, or the page's kind. */
function eyebrowOf(list: List, kind: PageKind, isGoals: boolean): string {
  if (isGoals) return 'Goals'
  return list.tag === undefined ? KIND_LABEL[kind] : `#${list.tag}`
}

function PageHead({ list, kind, isGoals }: PageProps) {
  return (
    <header className="view-head">
      <div className="view-heading">
        <span className="eyebrow">{eyebrowOf(list, kind, isGoals)}</span>
        <input
          className="view-title title-input"
          value={list.name}
          aria-label="Page name"
          onChange={(e) => useStore.getState().renameList(list.id, e.target.value)}
          onKeyDown={(e) => isEnter(e) && e.currentTarget.blur()}
        />
        {list.values !== undefined && <PointValues values={list.values} />}
      </div>
      <PageTools list={list} kind={kind} isGoals={isGoals} />
    </header>
  )
}

function PageCover({ list }: { list: List }) {
  return (
    <Cover
      cover={list.cover}
      pos={list.coverPos ?? 50}
      credit={list.coverCredit}
      searchHint={list.name}
      onCover={(c, credit) => useStore.getState().setPageCover(list.id, c, credit)}
      onPos={(p) => useStore.getState().setPageCoverPos(list.id, p)}
      onHide={() => useStore.getState().setPageCoverHidden(list.id, true)}
    />
  )
}

/** The page's content, drawn by its kind. */
function PageBody({ list, kind }: { list: List; kind: PageKind }) {
  switch (kind) {
    case 'journal': {
      return <JournalBody list={list} />
    }
    case 'board': {
      return <BoardBody list={list} />
    }
    case 'gantt': {
      return (
        <>
          <GanttBody list={list} />
          <GanttNotes list={list} />
        </>
      )
    }
    case 'social': {
      return <SocialBody list={list} />
    }
    case 'source': {
      return <SourceBody list={list} />
    }
    case 'list':
    case 'doc': {
      return (
        <>
          <DocToolbar list={list} />
          <TodoSection className="doc-body" blocks={list.items} loc={{ kind: 'list', listId: list.id }} doc />
        </>
      )
    }
  }
}

export function ListView({ listId }: { listId: string }) {
  const list = useStore((s) => s.data.lists.find((l) => l.id === listId))
  const usedForGoals = useStore((s) => isGoalsList(s.data, listId))
  if (!list) return null
  const kind: PageKind = list.kind ?? 'list'
  const isGoals = isDocKind(kind) && usedForGoals
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a shortcut for the pointer: the line it focuses is reached by keyboard directly
    <div className={'view list-view kind-' + kind} onClick={isDocKind(kind) ? writeOnEmptyClick : undefined}>
      {!list.coverHidden && <PageCover list={list} />}
      <PageHead list={list} kind={kind} isGoals={isGoals} />
      <PageBody list={list} kind={kind} />
    </div>
  )
}
