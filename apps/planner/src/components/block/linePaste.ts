// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ClipboardEvent } from 'react';
import { splitAtCaret } from '../../caret';
import { imageFiles } from '../../images';
import { asOneBlock, parseClipboard, type PastedBlock } from '../../paste';
import { newBlock, useStore, type Focus } from '../../store';
import { isBlankHtml, looksLikeUrl, normalizeUrl, textLength } from '../../text';
import type { Block, BlockType } from '../../types';
import { lineOf, type Line } from './actions';
import { linkHtml } from './html';
import type { Item } from './item';
import { adoptType, imageBlocks, startImage, toBlock } from './pasted';

const isEmpty = (el: HTMLElement) => (el.textContent ?? '').trim() === '';

// Images go in after this block; an empty text block becomes the first image.
function pastePictures({ el, loc, block, parentId }: Line, files: File[]) {
  const s = useStore.getState();
  const [first, ...rest] = files;
  if (first && isEmpty(el) && block.type === 'text') {
    startImage(first, block.id);
    s.spliceAfter(loc, block.id, { type: 'image', src: '' }, imageBlocks(rest), parentId);
  } else {
    s.spliceAfter(loc, block.id, {}, imageBlocks(files), parentId);
  }
}

// A pasted URL becomes a link on the selected text, or is inserted as a link.
function pasteLink(url: string, text: string) {
  const sel = globalThis.getSelection();
  if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url);
  else document.execCommand('insertHTML', false, linkHtml(url, text));
}

// One flat block is inserted at the caret, keeping this block's type (an empty block takes its type).
function pasteOne(line: Line, first: PastedBlock) {
  const { el, loc, block, parentId } = line;
  if (isEmpty(el) && first.type !== block.type) {
    el.innerHTML = first.text;
    const { id: _id, ...patch } = toBlock(first);
    useStore.getState().spliceAfter(loc, block.id, patch, [], parentId);
  } else {
    document.execCommand('insertHTML', false, first.text);
  }
}

/** Appends the text that was after the caret to the last pasted block, or puts it in a new block. */
function carryAfter(
  tail: Block[],
  after: string,
  type: BlockType,
): { tail: Block[]; focus?: Focus } {
  if (isBlankHtml(after)) return { tail };
  const last = tail.at(-1);
  if (last) {
    const joined = { ...last, text: last.text + after };
    return {
      tail: [...tail.slice(0, -1), joined],
      focus: { id: last.id, at: textLength(last.text) },
    };
  }
  const own = newBlock(type, after);
  return { tail: [own], focus: { id: own.id, at: 0 } };
}

/** Returns the first pasted block's type and contents, to apply to the empty block it is pasted into. */
const takenFrom = (first: PastedBlock): Partial<Block> => ({
  type: first.type,
  done: first.type === 'todo' ? !!first.done : undefined,
  ...(first.src ? { src: first.src } : {}),
  ...(first.rows ? { rows: first.rows } : {}),
  ...(first.header ? { header: true } : {}),
});

// Several blocks: the first is joined to this block at the caret, and the rest are inserted after it.
function pasteMany(line: Line, first: PastedBlock, rest: PastedBlock[]) {
  const { el, loc, block, parentId } = line;
  const empty = isEmpty(el);
  const { before, after } = splitAtCaret(el, true);
  const { tail, focus } = carryAfter(rest.map(toBlock), after, block.type);
  const head = (isBlankHtml(before) ? '' : before) + first.text;
  const patch: Partial<Block> = {
    text: line.withTime(head),
    ...(empty && first.type !== block.type ? takenFrom(first) : {}),
    ...(first.children?.length
      ? { children: [...(block.children ?? []), ...first.children.map(toBlock)] }
      : {}),
  };
  el.innerHTML = head;
  const caret = focus ?? (tail.length > 0 ? undefined : { id: block.id, at: null });
  useStore.getState().spliceAfter(loc, block.id, patch, tail, parentId, caret);
}

/**
 * Handles a paste into a block. One flat block is inserted at the caret (an empty block takes its
 * type). Several blocks: the first joins this block at the caret, the rest are inserted after it,
 * and the text after the caret is appended to the last one.
 */
export function onLinePaste(e: ClipboardEvent<HTMLDivElement>, item: Item) {
  const line = lineOf(item);
  if (!line) return;
  e.preventDefault();
  const files = imageFiles(e.clipboardData);
  if (files.length > 0) {
    pastePictures(line, files);
    return;
  }
  const text = e.clipboardData.getData('text/plain');
  const url = looksLikeUrl(text) ? normalizeUrl(text) : null;
  if (url) {
    pasteLink(url, text);
    return;
  }
  // On a social page several paragraphs are one post: insert them here with line breaks.
  const one = line.social ? asOneBlock(e.clipboardData) : null;
  if (one?.includes('<br>')) {
    document.execCommand('insertHTML', false, one);
    return;
  }
  const pasted = adoptType(parseClipboard(e.clipboardData), line.block.type);
  const [first, ...rest] = pasted;
  if (!first) return;
  if (pasted.length === 1 && !first.children?.length) pasteOne(line, first);
  else pasteMany(line, first, rest);
}
