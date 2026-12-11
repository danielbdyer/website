// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Block, BlockType } from '../../types';
import { GoalBody, GoalAdd } from '../GoalBody';
import { AddBlock } from './AddBlock';
import { AddLine } from './AddLine';
import { Body } from './Body';
import { grabRow, selectRow, startDrag } from './dragRow';
import { Grip } from './Grip';
import { editableItem, useItem, type BlockItemProps, type Item } from './item';
import { PointValues } from '../outline/PointFields';
import { Lead } from './Lead';
import { Tail } from './Tail';
import { GoalPick, SlashMenu, TypeMenu } from './TypeMenu';

/** Renders a block's row: its handle, markers, text or content, and any open menu or picker. */
function Row({ item }: { item: Item }) {
  const { selection, menu, goalPick, slash } = item;
  const here = editableItem(item);
  return (
    // role="presentation": the row only handles ⇧/⌘-clicks that bubble up from its controls.
    <div
      className={'block-row' + (selection.isSelected ? ' selected' : '')}
      role="presentation"
      onMouseDown={(e) => selectRow(e, item)}
    >
      {here && <Grip item={here} />}
      <Lead item={item} />
      <Body item={item} />
      <Tail item={item} />
      {menu.open && here && <TypeMenu item={here} />}
      {goalPick.open && <GoalPick item={item} />}
      {slash.open && <SlashMenu item={item} />}
    </div>
  );
}

const NEST_CLASS: Partial<Record<BlockType, string>> = {
  toggle: 'toggle-children',
  goal: 'nest-children goal-children',
};

/** Renders the child blocks and, under a toggle or a goal, the field for adding more. */
function ChildBlocks({ item }: { item: Item }) {
  const { block, loc, doc } = item;
  const children = block.children ?? [];
  const opens = block.type === 'toggle' || block.type === 'goal';
  if (
    opens ? block.collapsed || (loc === undefined && children.length === 0) : children.length === 0
  )
    return null;
  return (
    <div className={NEST_CLASS[block.type] ?? 'nest-children'}>
      <ul className="todos">
        {children.map((c) => (
          <BlockItem key={c.id} block={c} siblings={children} loc={loc} parentId={block.id} />
        ))}
      </ul>
      {loc && block.type === 'goal' && <GoalAdd block={block} loc={loc} />}
      {loc &&
        block.type === 'toggle' &&
        (doc ? (
          <AddLine
            loc={loc}
            parentId={block.id}
            placeholder={children.length > 0 ? '' : 'Empty toggle'}
          />
        ) : (
          <AddBlock loc={loc} parentId={block.id} />
        ))}
    </div>
  );
}

/**
 * Returns the row's classes: type and state, then any the host adds. Built here rather than in the
 * attribute, because the formatter's class sorting would treat "block" as a utility and move it.
 */
function rowClass(block: Block, extra: string | undefined): string {
  return (
    'block type-' +
    block.type +
    (block.done ? ' done' : '') +
    (block.eventId ? ' event' : '') +
    (extra ? ' ' + extra : '')
  );
}

export function BlockItem(props: BlockItemProps) {
  const { footer, hideChildren, grabAnywhere, className } = props;
  const item = useItem(props);
  const { block, loc, parentId, selection } = item;
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the row is a drag source for the pointer; the keyboard moves a block with ⌥↑↓ and the handle's Move to menu
    <li
      className={rowClass(block, className)}
      data-block-id={block.id}
      data-ref={loc ? JSON.stringify({ id: block.id, loc, parentId }) : undefined}
      // A selected row can be dragged from anywhere, not only by its handle.
      draggable={item.held || selection.isSelected}
      onDragStart={(e) => startDrag(e, item)}
      onDragEnd={() => item.hold(false)}
      onMouseDown={(e) => grabRow(e, item, grabAnywhere)}
      onMouseUp={() => grabAnywhere && item.hold(false)}
    >
      <Row item={item} />
      {block.values !== undefined && <PointValues values={block.values} />}
      {footer}
      {block.type === 'goal' && loc && !block.collapsed && <GoalBody block={block} />}
      {!hideChildren && <ChildBlocks item={item} />}
    </li>
  );
}
