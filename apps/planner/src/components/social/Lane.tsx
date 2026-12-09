// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { List } from '../../types'
import type { Loc } from '../../store'
import { AddBlock, BlockItem } from '../BlockItem'
import { DropLine, useTodoDrop } from '../TodoSection'
import { STATUS_FIELD, withStage, type PlacedPost } from '../../social'
import { PostMeta } from './PostMeta'
import { NONE } from './shared'

/**
 * Lists every idea (or draft) on the page, in the lane or on a day. A block dropped here takes the
 * lane's stage and, if it came from a day, comes off the calendar with its notes.
 */
export function Lane({ list, stage, rows, onOpen, off }: { list: List; stage: 'idea' | 'draft'; rows: PlacedPost[]; onOpen: (id: string) => void; off: boolean }) {
  const loc: Loc = { kind: 'list', listId: list.id }
  const { over, slot, dropProps } = useTodoDrop(loc, false, {
    patch: (b) => withStage(b, stage),
    // The lane shows only this stage's rows, so a drop slot between them maps to its index in the page's items.
    mapIndex: (i) => {
      const row = rows[i]
      return row?.loc.kind === 'list' ? list.items.indexOf(row.block) : undefined
    },
  })
  const onDays = rows.filter((r) => r.date).length
  const title = stage === 'idea' ? 'Ideas' : 'Drafts'

  return (
    <section className={'social-lane' + (over ? ' drag-over' : '') + (off ? ' off' : '')} aria-label={title} {...dropProps}>
      <header className="social-lane-head">
        <h3 className="social-title">{title}</h3>
        <span className="lane-count">{rows.length}</span>
        {onDays > 0 && <span className="lane-hint">{onDays} on the calendar</span>}
      </header>
      <ul className="todos">
        {rows.map(({ block, loc: at, date }) => (
          <BlockItem
            key={block.id}
            block={block}
            siblings={date ? (list.schedule?.[date] ?? NONE) : list.items}
            loc={at}
            hideChildren
            grabAnywhere
            className="lane-row"
            footer={<PostMeta list={list} loc={at} block={block} showDay onOpen={() => onOpen(block.id)} />}
          />
        ))}
      </ul>
      <AddBlock
        loc={loc}
        defaultType="bullet"
        placeholder={stage === 'idea' ? '+ Add an idea' : '+ Add a draft'}
        extra={{ fields: { [STATUS_FIELD]: stage } }}
      />
      <DropLine slot={slot} />
    </section>
  )
}
