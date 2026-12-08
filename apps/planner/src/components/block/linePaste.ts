// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ClipboardEvent } from 'react';
import { splitAtCaret } from '../../caret';
import { imageFiles } from '../../images';
import { asOneBlock, parseClipboard, type Pasted } from '../../paste';
import { newBlock, useStore, type Focus } from '../../store';
import { isBlankHtml, looksLikeUrl, normalizeUrl, textLength } from '../../text';
import type { Block, BlockType } from '../../types';
import { lineOf, type Line } from './actions';
import { linkHtml } from './html';
import type { Item } from './item';
import { adoptType, imageBlocks, startImage, toBlock } from './pasted';

const isEmpty = (el: HTMLElement) => (el.textContent ?? '').trim() === '';

// Pictures land under this line; an empty line becomes the first of them.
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

// A pasted URL links the selected text, or drops in as a link of its own.
function pasteLink(url: string, text: string) {
  const sel = globalThis.getSelection();
  if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url);
  else document.execCommand('insertHTML', false, linkHtml(url, text));
}

// One flat block goes in at the caret, keeping the line as it is (an empty line takes its kind).
function pasteOne(line: Line, first: Pasted) {
  const { el, loc, block, parentId } = line;
  if (isEmpty(el) && first.type !== block.type) {
    el.innerHTML = first.text;
    const { id: _id, ...patch } = toBlock(first);
    useStore.getState().spliceAfter(loc, block.id, patch, [], parentId);
  } else {
    document.execCommand('insertHTML', false, first.text);
  }
}

/** What sat after the caret goes on the end of the last pasted line, or onto a line of its own. */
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

/** The first pasted block's kind and contents, taken by the empty line it lands on. */
const takenFrom = (first: Pasted): Partial<Block> => ({
  type: first.type,
  done: first.type === 'todo' ? !!first.done : undefined,
  ...(first.src ? { src: first.src } : {}),
  ...(first.rows ? { rows: first.rows } : {}),
  ...(first.header ? { header: true } : {}),
});

// Several blocks: the first joins this line at the caret, the rest follow as lines of their own.
function pasteMany(line: Line, first: Pasted, rest: Pasted[]) {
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
 * Paste: one flat block goes in at the caret, keeping the line as it is (an empty line takes the
 * pasted block's kind). Several blocks: the first joins this line at the caret, the rest follow as
 * lines of their own, and whatever sat after the caret ends up at the end of the last one.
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
  // On a social page several paragraphs are one post: they go in here, with line breaks, as one.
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
