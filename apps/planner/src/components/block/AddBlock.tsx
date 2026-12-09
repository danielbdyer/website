// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ClipboardEvent } from 'react';
import { stripDuration } from '../../capacity';
import { moveCaretVertically } from '../../caret';
import { imageFiles } from '../../images';
import { isEnter } from '../../keys';
import { asOneBlock, parseClipboard, type PastedBlock } from '../../paste';
import { newBlock, useStore, type Loc } from '../../store';
import type { Block, BlockType } from '../../types';
import { draftPlace, useDraft } from './draft';
import { esc } from './html';
import { RULE_TYPED } from './kinds';
import { useOnSocialPage } from './page';
import { adoptType, imageBlocks, toBlock } from './pasted';
import { parseQuickAdd } from './shortcuts';

interface AddBlockProps {
  loc: Loc;
  parentId?: string;
  /** Block type created for plain text (markdown prefixes still win). */
  defaultType?: BlockType;
  placeholder?: string;
  /** Extra properties every block added here starts with (a social post's stage, say). */
  extra?: Partial<Block>;
}

/** Where an "+ Add" line adds blocks, and the defaults they start with. */
interface AddPlace {
  loc: Loc;
  parentId: string | undefined;
  defaultType: BlockType;
  extra: Partial<Block> | undefined;
}

function addTyped({ loc, parentId, defaultType, extra }: AddPlace, typed: string) {
  const parsed = parseQuickAdd(typed, defaultType);
  // "Write the docs 2h" → a to-do that will take two hours.
  const timed = parsed.type === 'todo' ? stripDuration(parsed.text) : { text: parsed.text };
  const seeded =
    timed.minutes || extra
      ? { ...extra, ...(timed.minutes ? { minutes: timed.minutes } : {}) }
      : undefined;
  useStore.getState().addBlock(loc, esc(timed.text), parsed.type, parentId, seeded);
}

/** True when the paste is one plain line, which goes into the field instead of becoming blocks. */
const isPlainLine = (pasted: PastedBlock[], first: PastedBlock) =>
  pasted.length === 1 &&
  !first.children?.length &&
  first.type !== 'image' &&
  first.type !== 'table' &&
  !/<[a-z]/i.test(first.text);

/** Handles a paste into an "+ Add" line. Returns true when the typed text was added as blocks with it. */
function pasteIntoAdd(
  e: ClipboardEvent<HTMLInputElement>,
  place: AddPlace,
  typed: string,
  social: boolean,
) {
  const { loc, parentId, defaultType, extra } = place;
  const s = useStore.getState();
  const files = imageFiles(e.clipboardData);
  if (files.length > 0) {
    e.preventDefault();
    s.insertBlocks(loc, undefined, imageBlocks(files), parentId, false);
    return false;
  }
  // On a social page several paragraphs are one post, kept together with line breaks.
  const one = social ? asOneBlock(e.clipboardData) : null;
  if (one?.includes('<br>')) {
    e.preventDefault();
    s.addBlock(loc, (typed ? esc(typed) + '<br>' : '') + one, defaultType, parentId, extra);
    return true;
  }
  // Several lines, a formatted line, an image or a table are added as blocks at once; one plain
  // line is pasted into the field as usual.
  const pasted = parseClipboard(e.clipboardData);
  const [first] = pasted;
  if (!first || isPlainLine(pasted, first)) return false;
  e.preventDefault();
  const blocks = adoptType(pasted, defaultType).map(toBlock);
  s.insertBlocks(
    loc,
    undefined,
    typed ? [newBlock(defaultType, esc(typed)), ...blocks] : blocks,
    parentId,
    false,
  );
  return true;
}

export function AddBlock({
  loc,
  parentId,
  defaultType = 'todo',
  placeholder = '+ Add',
  extra,
}: AddBlockProps) {
  const [text, setText] = useDraft(draftPlace(loc, parentId));
  const social = useOnSocialPage(loc);
  const place: AddPlace = { loc, parentId, defaultType, extra };

  return (
    <input
      className="add-input"
      placeholder={placeholder}
      value={text}
      onChange={(e) => {
        const v = e.target.value;
        // Three or more dashes alone add a divider at once and clear the field.
        if (RULE_TYPED.test(v.trim())) {
          useStore.getState().addBlock(loc, '', 'rule', parentId);
          setText('');
          return;
        }
        setText(v);
      }}
      onKeyDown={(e) => {
        if (isEnter(e) && text.trim()) {
          addTyped(place, text.trim());
          setText('');
        }
        if (
          e.key === 'ArrowUp' &&
          e.currentTarget.selectionStart === 0 &&
          moveCaretVertically(e.currentTarget, 'up')
        ) {
          e.preventDefault();
        }
      }}
      onPaste={(e) => {
        if (pasteIntoAdd(e, place, text.trim(), social)) setText('');
      }}
    />
  );
}
