// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { BlockType } from '../../types';

const LIST_TYPES: ReadonlySet<BlockType> = new Set<BlockType>(['todo', 'bullet', 'number']);
export const isListType = (t: BlockType) => LIST_TYPES.has(t);

/** Returns the type for a new block after one of this type: lists continue, others go back to text. */
export const nextTypeAfter = (type: BlockType): BlockType =>
  type === 'h1' ||
  type === 'h2' ||
  type === 'image' ||
  type === 'table' ||
  type === 'rule' ||
  type === 'calendar' ||
  type === 'source' ||
  type === 'reference'
    ? 'text'
    : type;

/** "---" on a line of its own (any number of dashes, nothing else) turns the line into a divider. */
export const RULE_TYPED = /^-{3,}$/;
/** Types whose content is not a line of text; typing "---" in one does not make a divider. */
export const KEEPS_SHAPE = (type: BlockType) =>
  type === 'image' ||
  type === 'table' ||
  type === 'goal' ||
  type === 'rule' ||
  type === 'calendar' ||
  type === 'source' ||
  type === 'reference';
/** Types with no text, so a block above or below is never merged with them. */
export const NO_TEXT = (type: BlockType) =>
  type === 'table' ||
  type === 'calendar' ||
  type === 'rule' ||
  type === 'source' ||
  type === 'reference';
/** Types the slash menu applies by replacing the block's text, since they have none. */
export type Shape = 'rule' | 'calendar';
