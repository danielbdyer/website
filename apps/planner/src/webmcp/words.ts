// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { BlockType } from '../types';

export const BLOCK_TYPE: Record<string, BlockType> = {
  todo: 'todo',
  'to-do': 'todo',
  task: 'todo',
  bullet: 'bullet',
  number: 'number',
  numbered: 'number',
  ol: 'number',
  heading: 'h2',
  h2: 'h2',
  title: 'h1',
  h1: 'h1',
  text: 'text',
  paragraph: 'text',
  goal: 'goal',
  objective: 'goal',
  divider: 'rule',
  rule: 'rule',
  hr: 'rule',
  separator: 'rule',
  calendar: 'calendar',
};

/** The block types edit_item can convert an item to and from: the ones that are one line of text. */
export const EDITABLE_KINDS = new Set<BlockType>(['todo', 'bullet', 'number', 'h2', 'h1', 'text']);

export const MAX_OUTPUT = 1400;

export const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Block text is stored as HTML; agents get plain text. */
export { plainText as plain } from '../text';

export const shortId = (id: string) => id.slice(0, 6);

/**
 * get_items shows six-character ids. A query shorter than this is matched as text only, so "ad" finds
 * "Ad copy", not an id that starts with "ad".
 */
export const ID_PREFIX_MIN = 4;

/**
 * Clips output to MAX_OUTPUT characters. It cuts at the end of a line and says how much was left out
 * and how to get it, so the agent does not take a clipped answer as complete.
 */
export function clipOutput(s: string): string {
  if (s.length <= MAX_OUTPUT) return s;
  const room = MAX_OUTPUT - 190;
  const lines = s.split('\n');
  // Each line takes at least its line break, so no more than `room` of them can fit.
  const reach = lines
    .slice(0, room)
    .reduce<number[]>((ends, line) => [...ends, (ends.at(-1) ?? 0) + line.length + 1], []);
  const fit = reach.findIndex((end) => end > room);
  const kept = lines.slice(0, fit === -1 ? reach.length : fit);
  const how =
    'Ask for less at once to see the rest: one day or page (where), a date, a narrower query, or a lower limit.';
  if (kept.length === 0) {
    // One long line: cut between its items when it has them, else between words.
    const head = s.slice(0, room);
    const at = head.lastIndexOf(' · ');
    return `${at > room / 2 ? head.slice(0, at) : head.replace(/\s+\S*$/, '')}\n… cut here: the answer was too long to show in full. ${how}`;
  }
  const left = lines.length - kept.length;
  return `${kept.join('\n')}\n… cut here: ${left} more line${left === 1 ? '' : 's'} not shown. ${how}`;
}
