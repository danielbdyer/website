// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useRef } from 'react';
import { moveCaretVertically } from '../../caret';
import { imageFiles } from '../../images';
import { isEnter } from '../../keys';
import { parseClipboard } from '../../paste';
import { newBlock, useStore, type Loc } from '../../store';
import { isBlankHtml, looksLikeUrl, normalizeUrl } from '../../text';
import type { Block } from '../../types';
import { linkHtml } from './html';
import { imageBlocks, toBlock } from './pasted';

/**
 * The line under a page's last block, where a document keeps going: whatever is typed or pasted
 * into it becomes real blocks, and the caret carries on in them.
 */
export function AddLine({
  loc,
  parentId,
  placeholder = '',
}: {
  loc: Loc;
  parentId?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const handOff = (blocks: Block[]) => {
    if (ref.current) ref.current.innerHTML = '';
    useStore.getState().insertBlocks(loc, undefined, blocks, parentId);
  };

  return (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- contentEditable puts the line in the tab order already
    <div
      ref={ref}
      role="textbox"
      aria-multiline="true"
      className={'add-line' + (placeholder ? ' first' : '')}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder}
      onInput={(e) => {
        const el = ref.current;
        if (e.nativeEvent.isComposing || !el) return;
        const html = el.innerHTML;
        if (isBlankHtml(html)) {
          if (html) el.innerHTML = '';
          return;
        }
        handOff([newBlock('text', html)]);
      }}
      onCompositionEnd={() => {
        const html = ref.current?.innerHTML ?? '';
        if (!isBlankHtml(html)) handOff([newBlock('text', html)]);
      }}
      onKeyDown={(e) => {
        if (isEnter(e) && !e.shiftKey) {
          e.preventDefault();
          handOff([newBlock('text')]);
        } else if (
          (e.key === 'ArrowUp' || e.key === 'ArrowLeft') &&
          moveCaretVertically(e.currentTarget, 'up')
        ) {
          e.preventDefault();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        const files = imageFiles(e.clipboardData);
        if (files.length > 0) return handOff(imageBlocks(files));
        const text = e.clipboardData.getData('text/plain');
        const url = looksLikeUrl(text) ? normalizeUrl(text) : null;
        if (url) return handOff([newBlock('text', linkHtml(url, text))]);
        const pasted = parseClipboard(e.clipboardData);
        if (pasted.length > 0) handOff(pasted.map(toBlock));
      }}
    />
  );
}
