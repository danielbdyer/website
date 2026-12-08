// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { CSSProperties, KeyboardEvent } from 'react';
import { goalStats, readout } from '../../goals';
import { isEnter } from '../../keys';
import { placeCaret } from '../../caret';
import { useStore } from '../../store';
import type { Block } from '../../types';
import { CalendarBlock } from '../CalendarBlock';
import { TableBlock } from '../TableBlock';
import { Editor } from './Editor';
import type { Item } from './item';
import { pendingImages } from './pasted';

function GoalReadout({ block }: { block: Block }) {
  const text = useStore((s) => readout(goalStats(s.data.week, s.data.archive, block.id)));
  return <span className="goal-readout">{text}</span>;
}

/** A line of text: the editor, and the goal it points at, or a goal's own readout. */
function TextBody({ item }: { item: Item }) {
  const { block } = item;
  const { goal, marker } = item.goals;
  return (
    <div className={'block-body' + (block.type === 'goal' ? ' goal-head' : '')}>
      <Editor item={item} />
      {goal && (marker === 'tag' || marker === 'plain') && (
        <button
          className={'goal-tag' + (marker === 'plain' ? ' plain' : '')}
          style={marker === 'tag' ? ({ '--goal': goal.hue } as CSSProperties) : undefined}
          title={`Goal: ${goal.label}`}
          onClick={() => item.menu.show()}
        >
          {goal.name}
        </button>
      )}
      {block.type === 'goal' && <GoalReadout block={block} />}
    </div>
  );
}

/** A picture, with its caption under it. */
function ImageBody({ item }: { item: Item }) {
  const { block, editorRef } = item;
  return (
    <div className={'image-body' + (block.align ? ' align-' + block.align : '')}>
      {!block.src && pendingImages.has(block.id) && (
        <div className="doc-image doc-image-pending" aria-hidden="true" />
      )}
      {block.src && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a shortcut for the pointer: the caption it focuses is reached by keyboard directly
        <img
          className="doc-image"
          src={block.src}
          alt=""
          draggable={false}
          onMouseDown={(e) => {
            // A click on the picture puts the caret in its caption.
            if (e.shiftKey || e.metaKey || e.ctrlKey) return;
            e.preventDefault();
            if (editorRef.current) placeCaret(editorRef.current, 'end');
          }}
        />
      )}
      <Editor item={item} />
    </div>
  );
}

/** A divider: a click (or Enter or Space) picks it up as a selection, so Backspace or Delete removes it. */
function RuleBody({ item }: { item: Item }) {
  const { block, loc, parentId, readOnly } = item;
  const select = () => {
    if (readOnly || !loc) return;
    useStore.getState().setSelection([{ id: block.id, loc, parentId }]);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!isEnter(e) && e.key !== ' ') return;
    e.preventDefault();
    select();
  };
  return (
    <div
      className="rule-body"
      role="button"
      tabIndex={0}
      aria-label="Divider"
      onClick={select}
      onKeyDown={onKeyDown}
    >
      <hr className="rule" />
    </div>
  );
}

/** What the row holds after its marks, by the block's kind. */
export function Body({ item }: { item: Item }) {
  const { block, loc, parentId } = item;
  switch (block.type) {
    case 'table': {
      return <TableBlock block={block} loc={loc} parentId={parentId} />;
    }
    case 'calendar': {
      return <CalendarBlock block={block} loc={loc} parentId={parentId} />;
    }
    case 'rule': {
      return <RuleBody item={item} />;
    }
    case 'image': {
      return <ImageBody item={item} />;
    }
    case 'todo':
    case 'bullet':
    case 'number':
    case 'toggle':
    case 'h1':
    case 'h2':
    case 'text':
    case 'goal': {
      return <TextBody item={item} />;
    }
  }
}
