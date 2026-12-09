// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { CSSProperties } from 'react';
import { goalHue } from '../../goals';
import { openLinkOnClick } from './html';
import { onLineInput } from './input';
import type { Item } from './item';
import { onLineKeyDown } from './keys';
import { onLinePaste } from './linePaste';

/** Renders the block's editable text. It is uncontrolled, so React never writes its contents. */
export function Editor({ item }: { item: Item }) {
  const { block, editorRef, readOnly } = item;
  const alignClass = block.align ? ' align-' + block.align : '';
  return (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- contentEditable already puts an editable block in the tab order; a read-only one (the archive) is left out
    <div
      ref={editorRef}
      role="textbox"
      aria-multiline="true"
      aria-readonly={readOnly || undefined}
      className={
        'block-text ' + block.type + (block.type === 'image' ? ' caption' : '') + alignClass
      }
      style={block.type === 'goal' ? ({ '--goal': goalHue(block) } as CSSProperties) : undefined}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      onInput={() => onLineInput(item)}
      onKeyDown={(e) => onLineKeyDown(e, item)}
      onBlur={() => {
        item.slash.hide();
        item.goalPick.hide();
      }}
      onClick={openLinkOnClick}
      onPaste={(e) => onLinePaste(e, item)}
    />
  );
}
