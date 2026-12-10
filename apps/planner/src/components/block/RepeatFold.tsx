// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import type { Routine, RoutineDay } from '../../types';
import { repeatLabel, routineDays, WEEKDAY_KEYS } from '../../week';
import { Fold } from './Fold';
import type { EditableItem } from './item';
import { DAY_CHIPS } from './options';
import { useRoutine } from './page';

/** Renders the day chips for a custom repeat; the block's own day is always included. */
function CustomDays({ item, routine }: { item: EditableItem; routine: Routine }) {
  const { block, loc } = item;
  const customDays = routineDays(routine);
  return (
    <div className="menu-row menu-days">
      {DAY_CHIPS.map((c) => {
        const on = customDays.includes(c.day);
        const own = loc.kind === 'day' && loc.day === c.day;
        const days = on ? customDays.filter((d) => d !== c.day) : [...customDays, c.day];
        return (
          <button
            key={c.day}
            className={on ? 'sel' : ''}
            disabled={own}
            title={own ? 'This day' : undefined}
            aria-pressed={on}
            onClick={() => useStore.getState().setRepeat(loc, block.id, days)}
          >
            {c.label}
          </button>
        );
      })}
    </div>
  );
}

export function RepeatFold({ item }: { item: EditableItem }) {
  const { block, loc, menu } = item;
  const routine = useRoutine(block);
  const setRepeat = (repeat: 'weekdays' | RoutineDay[] | false, close: boolean) => {
    useStore.getState().setRepeat(loc, block.id, repeat);
    if (close) menu.close();
  };
  return (
    <Fold
      label="Repeat…"
      current={routine ? repeatLabel(routine) : undefined}
      open={menu.fold === 'repeat'}
      onToggle={() => menu.toggleFold('repeat')}
    >
      <button
        className={routine?.repeat === 'weekdays' ? 'sel' : ''}
        onClick={() => setRepeat('weekdays', true)}
      >
        Every weekday
      </button>
      <button
        className={routine?.repeat === 'custom' ? 'sel' : ''}
        onClick={() => {
          // Switching to custom starts from the current repeat: the weekdays, or only this day.
          if (routine?.repeat !== 'custom') setRepeat(routine ? [...WEEKDAY_KEYS] : [], false);
        }}
      >
        Custom
      </button>
      {routine?.repeat === 'custom' && <CustomDays item={item} routine={routine} />}
      {routine && <button onClick={() => setRepeat(false, true)}>Stop repeating</button>}
    </Fold>
  );
}
