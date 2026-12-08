// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { BlockType } from '../../types';

const LIST_TYPES: ReadonlySet<BlockType> = new Set<BlockType>(['todo', 'bullet', 'number']);
export const isListType = (t: BlockType) => LIST_TYPES.has(t);

/** What a new line after this one should be: lists continue, everything else goes back to text. */
export const nextTypeAfter = (type: BlockType): BlockType =>
  type === 'h1' ||
  type === 'h2' ||
  type === 'image' ||
  type === 'table' ||
  type === 'rule' ||
  type === 'calendar'
    ? 'text'
    : type;

/** "---" on a line of its own (any number of dashes, nothing else) turns the line into a divider. */
export const RULE_TYPED = /^-{3,}$/;
/** Kinds that hold something other than a line of text; typing "---" into one is left alone. */
export const KEEPS_SHAPE = (type: BlockType) =>
  type === 'image' || type === 'table' || type === 'goal' || type === 'rule' || type === 'calendar';
/** Kinds with no line of text to join to or from: a line above or below them stays its own. */
export const NO_TEXT = (type: BlockType) =>
  type === 'table' || type === 'calendar' || type === 'rule';
/** Kinds a line becomes from the slash menu by replacing it outright, since they carry no text. */
export type Shape = 'rule' | 'calendar';
