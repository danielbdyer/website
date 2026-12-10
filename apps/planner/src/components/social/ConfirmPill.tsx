// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useRef, useState } from 'react'
import type { List } from '../../types'
import { useStore, type BlockRef } from '../../store'
import { plainText } from '../../text'
import { useDismiss } from '../dismiss'
import { STATUS_FIELD, postsToConfirm, stateOf } from '../../social'
import { IconCheck } from './icons'
import { fmtDay, todayISO } from './shared'

/** The label of the button that marks every listed post as posted. */
function confirmAllLabel(count: number): string {
  if (count === 1) return 'Yes, mark it as posted'
  return count === 2 ? 'Yes, mark both as posted' : 'Yes, mark all as posted'
}

const confirm = (refs: BlockRef[]) => useStore.getState().setFieldsMany(refs, { [STATUS_FIELD]: 'posted' })

/**
 * The count of posts that need confirming (scheduled posts and drafts whose day has passed), as a
 * button that opens a list with a confirm button for each.
 */
export function ConfirmPill({ list }: { list: List }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(ref, open, () => setOpen(false))
  const today = todayISO()
  const late = postsToConfirm(list, today)
  if (late.length === 0 && open) setOpen(false)
  if (late.length === 0) return null

  return (
    <div className="confirm-wrap" ref={ref}>
      <button className="confirm-pill" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="status-ring" aria-hidden="true" />
        {late.length} to confirm
      </button>
      {open && (
        <div className="confirm-pop" role="dialog" aria-label="Posts still unconfirmed">
          <div className="pop-head">Did these go out?</div>
          {late.map((p) => (
            <div className="confirm-row" key={p.block.id}>
              <span className="when">{fmtDay(p.date ?? '')}</span>
              <span className="what">{plainText(p.block.text) || 'Untitled post'}</span>
              <span className="confirm-end">
                {stateOf(p.block, p.date ?? today, today) === 'lapsed' && (
                  <span className="confirm-note" title="Still a draft when its day passed">
                    draft
                  </span>
                )}
                <button className="post-act ok" aria-label="Yes, mark as posted" onClick={() => confirm([{ id: p.block.id, loc: p.loc }])}>
                  <IconCheck />
                </button>
              </span>
            </div>
          ))}
          <hr className="pop-rule" />
          <button
            className="confirm-all"
            onClick={() => {
              confirm(late.map((p) => ({ id: p.block.id, loc: p.loc })))
              setOpen(false)
            }}
          >
            {confirmAllLabel(late.length)}
          </button>
        </div>
      )}
    </div>
  )
}
