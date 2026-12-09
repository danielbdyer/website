// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useContext, useState, type ReactNode, type RefObject } from 'react';
import { goals as goalsOf, isGoalsList, type Goal } from '../../goals';
import { useStore, type BlockRef, type Loc } from '../../store';
import { goalMarkerOf, type Block, type GoalMarker } from '../../types';
import { DocContext } from './context';
import { useEditor } from './useEditor';
import { useTypeMenu, type TypeMenu } from './menu';
import { CALENDAR_OPTION, GOAL_OPTION, TYPE_OPTIONS, type TypeOption } from './options';
import { useCalendarOffered, useOnSocialPage } from './page';
import { usePicker, type Picker } from './picker';

export interface BlockItemProps {
  block: Block;
  siblings: Block[];
  loc?: Loc; // absent → read-only (archive)
  parentId?: string;
  /** Extra content rendered inside the block, under the text row (e.g. board card fields). */
  footer?: ReactNode;
  /** Do not render child blocks here; another component (an idea's modal) shows them. */
  hideChildren?: boolean;
  /** Allow dragging the block from anywhere on its row except the text, not only by the handle. */
  grabAnywhere?: boolean;
  /** Extra classes on the row, for a host that styles blocks by their state (a social post's stage). */
  className?: string;
}

/** The selection state for one block. */
export interface Selection {
  readonly selected: BlockRef[];
  readonly isSelected: boolean;
  /** True when this block is one of several selected; an action on it applies to all of them. */
  readonly many: boolean;
}

/** The goal state for one block. */
export interface Goals {
  readonly all: Goal[];
  /** The goal this block links to, unless the block is a direct child of that goal. */
  readonly goal: Goal | undefined;
  /** True when the block can link to a goal: it is editable, is not a goal, and goals exist. */
  readonly canLink: boolean;
  readonly marker: GoalMarker;
}

/** A block with its location, its menu and pickers, its selection and goal state, and its editor. */
export interface Item {
  readonly block: Block;
  readonly siblings: Block[];
  readonly loc: Loc | undefined;
  readonly parentId: string | undefined;
  readonly readOnly: boolean;
  readonly doc: boolean;
  readonly social: boolean;
  readonly editorRef: RefObject<HTMLDivElement | null>;
  readonly withTime: (html: string) => string;
  readonly typeOptions: TypeOption[];
  readonly slash: Picker<TypeOption>;
  readonly goalPick: Picker<Goal>;
  readonly menu: TypeMenu;
  readonly selection: Selection;
  readonly goals: Goals;
  /** True while the row is held for dragging (by its handle, or anywhere if `grabAnywhere` is set). */
  readonly held: boolean;
  readonly hold: (held: boolean) => void;
}

/** An item with a location, so it can be edited (an archived week's blocks have none). */
export type EditableItem = Item & { readonly loc: Loc };

function useSelection(id: string): Selection {
  const selected = useStore((s) => s.selected);
  const isSelected = selected.some((r) => r.id === id);
  return { selected, isSelected, many: isSelected && selected.length > 1 };
}

function useGoals(block: Block, parentId: string | undefined, readOnly: boolean): Goals {
  const all = useStore((s) => goalsOf(s.data));
  const marker = useStore((s) => goalMarkerOf(s.data.settings.goalMarker));
  // A goal's direct children don't show its name again.
  const goal =
    block.goalId && parentId !== block.goalId ? all.find((g) => g.id === block.goalId) : undefined;
  return { all, goal, canLink: !readOnly && all.length > 0 && block.type !== 'goal', marker };
}

function useTypeOptions(loc: Loc | undefined): TypeOption[] {
  const onGoalsPage = useStore((s) => loc?.kind === 'list' && isGoalsList(s.data, loc.listId));
  const calendarOffered = useCalendarOffered(loc);
  return [
    ...TYPE_OPTIONS,
    ...(onGoalsPage ? [GOAL_OPTION] : []),
    ...(calendarOffered ? [CALENDAR_OPTION] : []),
  ];
}

export function useItem({ block, siblings, loc, parentId }: BlockItemProps): Item {
  const readOnly = !loc;
  const [held, hold] = useState(false);
  const menu = useTypeMenu();
  const doc = useContext(DocContext);
  const social = useOnSocialPage(loc);
  const goals = useGoals(block, parentId, readOnly);
  const typeOptions = useTypeOptions(loc);
  const slash = usePicker((q) =>
    typeOptions.filter((o) => o.label.toLowerCase().includes(q) || o.keywords.includes(q)),
  );
  const goalPick = usePicker((q) => goals.all.filter((g) => g.name.toLowerCase().includes(q)));
  const { editorRef, withTime } = useEditor(block, (q) => slash.show(q, true));
  const selection = useSelection(block.id);
  return {
    block,
    siblings,
    loc,
    parentId,
    readOnly,
    doc,
    social,
    editorRef,
    withTime,
    typeOptions,
    slash,
    goalPick,
    menu,
    selection,
    goals,
    held,
    hold,
  };
}

/** Returns the item as an `EditableItem` if it has a location. */
export const editableItem = (item: Item): EditableItem | undefined =>
  item.loc ? { ...item, loc: item.loc } : undefined;
