// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { MouseEvent } from 'react';
import { placeCaret } from '../../caret';

export const focusEnd = (el: HTMLElement) => placeCaret(el, 'end');

export const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const escAttr = (s: string) => esc(s).replaceAll('"', '&quot;');

/** Returns a link to `url` whose text is the pasted text. */
export const linkHtml = (url: string, text: string) =>
  `<a href="${escAttr(url)}">${esc(text.trim())}</a>`;

/** Opens a link in a block in a new tab on a plain click; ⌥-click only places the caret. */
export function openLinkOnClick(e: MouseEvent<HTMLElement>) {
  const anchor = (e.target as HTMLElement).closest('a');
  if (!anchor || !e.currentTarget.contains(anchor) || e.altKey) return;
  // A drag that ended on the link was a selection, not a click to follow.
  const sel = globalThis.getSelection();
  if (sel && !sel.isCollapsed) return;
  const href = anchor.getAttribute('href') ?? '';
  if (!/^(https?:|mailto:)/i.test(href)) return;
  e.preventDefault();
  globalThis.open(href, '_blank', 'noopener');
}
