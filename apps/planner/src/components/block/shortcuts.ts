// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { KeyboardEvent } from 'react';
import type { Align, BlockType } from '../../types';
import { RULE_TYPED } from './kinds';

/** ⌘⌥0/1/2 for text and headings, ⌘⇧7/8/9 for numbered, bulleted and to-do lists (as in Docs). */
export function shortcutType(e: KeyboardEvent<HTMLElement>): BlockType | null {
  if (!(e.metaKey || e.ctrlKey)) return null;
  if (e.altKey && !e.shiftKey) {
    if (e.code === 'Digit0') return 'text';
    if (e.code === 'Digit1') return 'h1';
    if (e.code === 'Digit2') return 'h2';
  }
  if (e.shiftKey && !e.altKey) {
    if (e.code === 'Digit7') return 'number';
    if (e.code === 'Digit8') return 'bullet';
    if (e.code === 'Digit9') return 'todo';
  }
  return null;
}

/** ⌘⇧L / ⌘⇧E / ⌘⇧R set the alignment (as in Docs); null when the key is something else. */
export function shortcutAlign(e: KeyboardEvent<HTMLElement>): { align: Align | undefined } | null {
  if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || e.altKey) return null;
  if (e.code === 'KeyL') return { align: undefined };
  if (e.code === 'KeyE') return { align: 'center' };
  if (e.code === 'KeyR') return { align: 'right' };
  return null;
}

/** Returns the "#query" before the caret, used to filter the goal picker, or null if there is none. */
export function goalQueryIn(plain: string): string | null {
  const m = /(^|\s)#([^\s#]*)$/.exec(plain);
  // A lone "#" at the start is the heading shortcut, not a goal.
  if (!m || (m.index === 0 && m[2] === '')) return null;
  return (m[2] ?? '').toLowerCase();
}

// Typed at the start of a block, followed by a space.
export const MD_SHORTCUTS: readonly (readonly [RegExp, BlockType])[] = [
  [/^##$/, 'h2'],
  [/^#$/, 'h1'],
  [/^[-*]$/, 'bullet'],
  [/^1[.)]$/, 'number'],
  [/^\[ ?\]$/, 'todo'],
  [/^>$/, 'toggle'],
];

export function parseQuickAdd(raw: string, fallback: BlockType): { type: BlockType; text: string } {
  if (RULE_TYPED.test(raw)) return { type: 'rule', text: '' };
  if (raw.startsWith('## ')) return { type: 'h2', text: raw.slice(3) };
  if (raw.startsWith('# ')) return { type: 'h1', text: raw.slice(2) };
  if (raw.startsWith('- ') || raw.startsWith('* ')) return { type: 'bullet', text: raw.slice(2) };
  if (/^1[.)] /.test(raw)) return { type: 'number', text: raw.slice(3) };
  if (raw.startsWith('> ')) return { type: 'toggle', text: raw.slice(2) };
  if (raw.startsWith('[] ') || raw.startsWith('[ ] ')) {
    return { type: 'todo', text: raw.slice(raw.indexOf(']') + 2) };
  }
  return { type: fallback, text: raw };
}
