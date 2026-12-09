// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { blockMinutes, dayLoad, formatLoad, formatMinutes, totalMinutes } from '../capacity';
import { goalById } from '../goals';
import { useStore } from '../store';
import type { Block, BlockType } from '../types';
import { plain } from './words';

/** How each kind of item is marked in a listing; to-dos show whether they are done. */
const MARKS: Partial<Record<BlockType, string>> = {
  bullet: '•',
  number: '1.',
  h1: '#',
  h2: '#',
  image: '[image]',
  table: '[table]',
  goal: '◎',
};

function markOf(b: Block): string {
  if (b.type === 'todo') return b.done ? '[x]' : '[ ]';
  return MARKS[b.type] ?? '–';
}

export function describe(b: Block): string {
  if (b.type === 'rule') return '——— (divider)';
  if (b.type === 'calendar') return '[calendar] (its dated items are listed by day)';
  const t = plain(b.text) || '(empty)';
  const { minutes, assumed } = blockMinutes(b);
  const goal = goalById(useStore.getState().data, b.goalId);
  return `${markOf(b)} ${t}${minutes ? ` (${assumed ? '~' : ''}${formatMinutes(minutes)})` : ''}${goal ? ` [goal: ${goal.label}]` : ''}`;
}

/** An item listed under its goal, without the goal tag that would only repeat it. */
export const describeUnderGoal = (b: Block) => describe(b).replace(/ \[goal:[^\]]*\]$/, '');

/** " (5h of 8h, over by 1h: 3h meetings, 2h to-dos)" for a day with hours on it. */
export function loadNote(blocks: Block[], capacity: number | null): string {
  const load = dayLoad(blocks);
  const total = totalMinutes(load);
  if (!total) return '';
  const cap = capacity
    ? ` of ${formatMinutes(capacity)}${total > capacity ? `, over by ${formatMinutes(total - capacity)}` : ''}`
    : '';
  const assumed = load.assumed
    ? `; ~ = ${formatMinutes(load.assumed)} assumed at 30m per meeting`
    : '';
  return ` (${formatLoad(load)}${cap}: ${formatMinutes(load.meetings)} meetings, ${formatMinutes(load.todos)} to-dos${assumed})`;
}
