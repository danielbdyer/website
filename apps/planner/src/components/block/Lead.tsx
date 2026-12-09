// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { CSSProperties } from 'react';
import { goalHue } from '../../goals';
import { useStore } from '../../store';
import type { Item } from './item';

/** Expands and collapses a toggle's or a goal's child blocks. */
function Caret({ item, className }: { item: Item; className: string }) {
  const { block, loc, parentId } = item;
  return (
    <button
      className={className + (block.collapsed ? '' : ' open')}
      aria-label={block.collapsed ? 'Expand' : 'Collapse'}
      onClick={() =>
        loc &&
        useStore.getState().updateBlock(loc, block.id, { collapsed: !block.collapsed }, parentId)
      }
    >
      <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
        <path d="M4.2 2.2 9.3 6l-5.1 3.8z" />
      </svg>
    </button>
  );
}

function Check({ item }: { item: Item }) {
  const { block, loc, parentId, selection, readOnly } = item;
  return (
    <button
      className="check"
      disabled={readOnly}
      aria-label={block.done ? 'Mark not done' : 'Mark done'}
      onClick={(e) => {
        if (e.shiftKey || e.metaKey || e.ctrlKey || !loc) return;
        const s = useStore.getState();
        // When several blocks are selected, this checkbox sets all of them.
        if (selection.many) s.setDoneMany(selection.selected, !block.done);
        else s.updateBlock(loc, block.id, { done: !block.done }, parentId);
      }}
    >
      {block.done && (
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path
            d="M1.5 5.5L4 8l4.5-6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}

/** Renders what comes before a block's text: its goal's dot, a caret, a checkbox or a list marker. */
export function Lead({ item }: { item: Item }) {
  const { block } = item;
  const { goal, marker } = item.goals;
  return (
    <>
      {goal && marker === 'dot' && (
        <button
          className="goal-dot-mark"
          style={{ background: goal.hue }}
          title={`Goal: ${goal.name}`}
          aria-label={`Goal: ${goal.name}`}
          onClick={() => item.menu.show()}
        />
      )}
      {block.type === 'goal' && (
        <>
          <Caret item={item} className="toggle-caret goal-caret" />
          <span
            className="goal-dot"
            style={{ '--goal': goalHue(block) } as CSSProperties}
            aria-hidden="true"
          />
        </>
      )}
      {block.type === 'todo' && <Check item={item} />}
      {block.type === 'bullet' && <span className="marker">•</span>}
      {block.type === 'number' && <span className="marker num" aria-hidden="true" />}
      {block.type === 'toggle' && <Caret item={item} className="toggle-caret" />}
    </>
  );
}
