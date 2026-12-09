// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { formatMinutes } from '../../capacity';
import { goalHue } from '../../goals';
import { TAG_COLORS, useStore } from '../../store';
import { linkGoal, moveTo } from './actions';
import { Fold } from './Fold';
import type { EditableItem } from './item';
import { destinations, TAKES } from './options';

export function GoalFold({ item }: { item: EditableItem }) {
  const { block, menu } = item;
  const { all, goal } = item.goals;
  return (
    <Fold
      label="Goal…"
      current={goal?.name}
      open={menu.fold === 'goal'}
      onToggle={() => menu.toggleFold('goal')}
    >
      {all.map((g) => (
        <button
          key={g.id}
          className={'goal-row' + (block.goalId === g.id ? ' sel' : '')}
          onClick={() => linkGoal(item, block.goalId === g.id ? null : g)}
        >
          <span className="goal-swatch" style={{ background: g.hue }} aria-hidden="true" />
          {g.name}
        </button>
      ))}
      {block.goalId && <button onClick={() => linkGoal(item, null)}>No goal</button>}
    </Fold>
  );
}

export function MoveFold({ item }: { item: EditableItem }) {
  const { menu } = item;
  return (
    <Fold label="Move to…" open={menu.fold === 'move'} onToggle={() => menu.toggleFold('move')}>
      {destinations(item.loc).map((d) => (
        <button key={d.label + JSON.stringify(d.loc)} onClick={() => moveTo(item, d.loc, d.label)}>
          {d.label}
        </button>
      ))}
    </Fold>
  );
}

export function DurationFold({ item }: { item: EditableItem }) {
  const { block, loc, parentId, menu } = item;
  return (
    <Fold
      label="Duration…"
      current={block.minutes ? formatMinutes(block.minutes) : undefined}
      open={menu.fold === 'duration'}
      onToggle={() => menu.toggleFold('duration')}
    >
      <div className="menu-row">
        {TAKES.map((m) => (
          <button
            key={m}
            className={block.minutes === m ? 'sel' : ''}
            onClick={() => {
              useStore
                .getState()
                .updateBlock(
                  loc,
                  block.id,
                  { minutes: block.minutes === m ? undefined : m },
                  parentId,
                );
              menu.close();
            }}
          >
            {formatMinutes(m)}
          </button>
        ))}
      </div>
    </Fold>
  );
}

/** A goal's colour, from the tag palette. */
export function Colours({ item }: { item: EditableItem }) {
  const { block, loc, parentId, menu } = item;
  return (
    <>
      <div className="menu-label">Colour</div>
      <div className="menu-row goal-colours">
        {TAG_COLORS.map((c, i) => (
          <button
            key={c}
            className={goalHue(block) === c ? 'sel' : ''}
            style={{ background: c }}
            aria-label={`Colour ${i + 1}`}
            onClick={() => {
              useStore.getState().updateBlock(loc, block.id, { hue: i }, parentId);
              menu.close();
            }}
          />
        ))}
      </div>
    </>
  );
}
