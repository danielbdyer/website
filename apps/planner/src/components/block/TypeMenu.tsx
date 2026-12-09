// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { applyType, lineOf, linkGoal, moveTo, turnInto } from './actions';
import { Colours, DurationFold, GoalFold, MoveFold } from './folds';
import type { Item, EditableItem } from './item';
import { DAY_CHIPS } from './options';
import { RepeatFold } from './RepeatFold';

/** Renders the handle menu: move the block to a day, change its type, and the expandable rows. */
export function TypeMenu({ item }: { item: EditableItem }) {
  const { block, loc, parentId, selection, typeOptions, goals } = item;
  // Only a day's own top-level to-dos can repeat; events and Notes items can't.
  const canRepeat =
    loc.kind === 'day' &&
    loc.day !== 'notes' &&
    block.type === 'todo' &&
    !parentId &&
    !block.eventId;
  return (
    // Not a control: stops presses inside the menu from reaching the row, so they don't drag or select it.
    <div
      className="slash-menu type-menu"
      role="presentation"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Days come first, because moving a block to a day is the menu's most common use. */}
      <div className="menu-row menu-days">
        {DAY_CHIPS.flatMap((c) =>
          loc.kind === 'day' && loc.day === c.day
            ? []
            : [
                <button
                  key={c.day}
                  onClick={() =>
                    moveTo(
                      item,
                      { kind: 'day', day: c.day },
                      c.label === 'Wknd' ? 'the weekend' : c.label,
                    )
                  }
                >
                  {c.label}
                </button>,
              ],
        )}
      </div>
      <div className="menu-label">
        {selection.many ? `Turn ${selection.selected.length} into` : 'Turn into'}
      </div>
      {typeOptions.flatMap((o) =>
        o.type === 'rule' || o.type === 'calendar'
          ? []
          : [
              <button
                key={o.type}
                className={o.type === block.type && !selection.many ? 'sel' : ''}
                onClick={() => turnInto(item, o.type)}
              >
                {o.label}
              </button>,
            ],
      )}
      {goals.canLink && !selection.many && <GoalFold item={item} />}
      <MoveFold item={item} />
      {block.type === 'todo' && !selection.many && <DurationFold item={item} />}
      {canRepeat && <RepeatFold item={item} />}
      {block.type === 'goal' && <Colours item={item} />}
    </div>
  );
}

/** The goals that match the "#query" typed before the caret. */
export function GoalPick({ item }: { item: Item }) {
  const { goalPick } = item;
  return (
    <div className="slash-menu goal-pick">
      {goalPick.options.map((g, i) => (
        <button
          key={g.id}
          className={'goal-row' + (i === goalPick.index ? ' sel' : '')}
          onMouseDown={(e) => {
            e.preventDefault();
            linkGoal(item, g, true);
          }}
        >
          <span className="goal-swatch" style={{ background: g.hue }} aria-hidden="true" />
          {g.label}
        </button>
      ))}
      <div className="menu-hint-row">Enter links it · Esc keeps typing</div>
    </div>
  );
}

/** The kinds that match the "/query" typed at the start of a line. */
export function SlashMenu({ item }: { item: Item }) {
  const { slash } = item;
  return (
    <div className="slash-menu">
      {slash.options.map((o, i) => (
        <button
          key={o.type}
          className={i === slash.index ? 'sel' : ''}
          onMouseDown={(e) => {
            e.preventDefault();
            const line = lineOf(item);
            if (line) applyType(line, o.type);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
