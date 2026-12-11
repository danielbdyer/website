// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { AppData, Block } from '../types'
import { WEEKDAYS } from '../types'
import { findBlock, siblingsOf, useStore, type BlockRef, type Loc } from '../store'
import { TYPE_OPTIONS } from './BlockItem'
import { serializeBlocks } from '../paste'
import { pageLoc } from './pageLoc'

/** True while something is being typed into: keys and the clipboard belong to it, not the selection. */
function typingSomewhere(): boolean {
  const el = document.activeElement as HTMLElement | null
  return !!el && (el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')
}

interface Target {
  label: string
  loc: Loc
  group: string
}

/** Notes first: the week's parking spot is where things go unless a day is picked. */
const THIS_WEEK: Target[] = [
  { label: 'Notes', loc: { kind: 'day', day: 'notes' }, group: 'This week' },
  ...WEEKDAYS.map((w): Target => ({ label: w.label, loc: { kind: 'day', day: w.key }, group: 'This week' })),
  { label: 'Weekend', loc: { kind: 'day', day: 'weekend' }, group: 'This week' },
]

/** Where the selection can move: the week's days, then every page that takes blocks. */
const moveTargets = (data: AppData): Target[] => [
  ...THIS_WEEK,
  ...data.lists.flatMap((l): Target[] => {
    const loc = pageLoc(l)
    return loc ? [{ label: l.name, loc, group: 'Pages' }] : []
  }),
]

/** Targets under their group's label, in the order the groups first appear. */
const byGroup = (targets: Target[]) =>
  [...new Set(targets.map((t) => t.group))].map((group) => ({ group, targets: targets.filter((t) => t.group === group) }))

/** The selected blocks that are still in the document. */
const blocksOf = (data: AppData, refs: BlockRef[]): Block[] => refs.flatMap((r) => findBlock(data, r) ?? [])

const deleteSelection = (selected: BlockRef[]) => {
  useStore.getState().deleteMany(selected)
  useStore.getState().clearSelection()
}

/** The rows leave this view, so the toast says where they went and offers the way back. */
const moveSelection = (selected: BlockRef[], to: Loc, label: string) => {
  const n = selected.length
  useStore.getState().moveMany(selected, to)
  useStore.getState().clearSelection()
  useStore.getState().notify(n === 1 ? `Moved to ${label}` : `Moved ${n} items to ${label}`)
}

/** ⇧↓ / ⇧↑ grow or shrink the selection a line at a time. Stepping back over a selected line lets
 *  it go; stepping onto a new one takes it. */
function stepSelection(selected: BlockRef[], data: AppData, down: boolean) {
  const last = selected.at(-1)
  if (!last) return
  const sibs = siblingsOf(data, last)
  const next = sibs[sibs.findIndex((b) => b.id === last.id) + (down ? 1 : -1)]
  if (!next) return
  if (selected.some((r) => r.id === next.id)) useStore.getState().setSelection(selected.filter((r) => r.id !== last.id))
  else useStore.getState().selectRange({ id: next.id, loc: last.loc, parentId: last.parentId })
}

/** Delete or Backspace removes the selection, Tab and ⇧Tab nest it and lift it out, and ⇧↓ / ⇧↑
 *  grow or shrink it, as long as nothing is being typed into. */
const onSelectionKey = (selected: BlockRef[], data: AppData) => (e: KeyboardEvent) => {
  if (typingSomewhere()) return
  if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault()
    deleteSelection(selected)
    return
  }
  if (e.key === 'Tab') {
    e.preventDefault()
    if (e.shiftKey) useStore.getState().outdentMany(selected)
    else useStore.getState().indentMany(selected)
    return
  }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.shiftKey) {
    e.preventDefault()
    stepSelection(selected, data, e.key === 'ArrowDown')
  }
}

/** ⌘C / ⌘X take the selected lines with them, unless text is selected inside one. */
const onSelectionCopy = (selected: BlockRef[], data: AppData) => (e: ClipboardEvent) => {
  if (typingSomewhere() && !globalThis.getSelection()?.isCollapsed) return
  const blocks = blocksOf(data, selected)
  if (blocks.length === 0 || !e.clipboardData) return
  const { html, text } = serializeBlocks(blocks)
  e.clipboardData.setData('text/html', html)
  e.clipboardData.setData('text/plain', text)
  e.preventDefault()
  if (e.type === 'cut') deleteSelection(selected)
}

function useSelectionKeys(selected: BlockRef[], data: AppData) {
  useEffect(() => {
    if (selected.length === 0) return
    const onKey = onSelectionKey(selected, data)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected, data])
}

function useSelectionClipboard(selected: BlockRef[], data: AppData) {
  useEffect(() => {
    if (selected.length === 0) return
    const onCopy = onSelectionCopy(selected, data)
    document.addEventListener('copy', onCopy)
    document.addEventListener('cut', onCopy)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('cut', onCopy)
    }
  }, [selected, data])
}

function MenuWrap({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="select-menu-wrap">
      <button className={open ? 'open' : ''} onClick={onToggle}>
        {label}
      </button>
      {open && children}
    </div>
  )
}

function MoveMenu({ selected, data }: { selected: BlockRef[]; data: AppData }) {
  return (
    <div className="select-menu">
      {byGroup(moveTargets(data)).map(({ group, targets }) => (
        <div key={group}>
          <div className="menu-label">{group}</div>
          {targets.map((t) => (
            <button key={t.label + group} onClick={() => moveSelection(selected, t.loc, t.label)}>
              {t.label}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}

function TypeMenu({ selected, onChosen }: { selected: BlockRef[]; onChosen: () => void }) {
  return (
    <div className="select-menu">
      {TYPE_OPTIONS.map((o) => (
        <button
          key={o.type}
          onClick={() => {
            useStore.getState().convertMany(selected, o.type)
            onChosen()
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Floating actions for the blocks currently selected: check off, move, turn into, delete. */
export function SelectionBar() {
  const selected = useStore((s) => s.selected)
  const data = useStore((s) => s.data)
  const [menu, setMenu] = useState<'move' | 'type' | null>(null)

  // With nothing selected there is no bar, and its menu does not wait open for the next selection.
  if (selected.length === 0 && menu !== null) setMenu(null)
  useSelectionKeys(selected, data)
  useSelectionClipboard(selected, data)
  if (selected.length === 0) return null

  const todos = blocksOf(data, selected).filter((b) => b.type === 'todo')
  const allDone = todos.length > 0 && todos.every((b) => b.done)
  const toggle = (which: 'move' | 'type') => setMenu(menu === which ? null : which)

  return createPortal(
    <div className="select-bar" role="toolbar" aria-label="Selected items">
      <span className="select-count">{selected.length} selected</span>
      {todos.length > 0 && (
        <button onClick={() => useStore.getState().setDoneMany(selected, !allDone)}>{allDone ? 'Uncheck' : 'Check off'}</button>
      )}
      <MenuWrap label="Move to…" open={menu === 'move'} onToggle={() => toggle('move')}>
        <MoveMenu selected={selected} data={data} />
      </MenuWrap>
      <MenuWrap label="Turn into…" open={menu === 'type'} onToggle={() => toggle('type')}>
        <TypeMenu selected={selected} onChosen={() => setMenu(null)} />
      </MenuWrap>
      <button className="danger" onClick={() => deleteSelection(selected)}>
        Delete
      </button>
      <button className="dismiss" title="Clear selection (Esc)" aria-label="Clear selection" onClick={() => useStore.getState().clearSelection()}>
        ×
      </button>
    </div>,
    document.body,
  )
}
