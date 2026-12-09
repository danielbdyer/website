// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { ChangeEvent } from 'react';
import { DEFAULT_DAY_HOURS } from '../../capacity';
import { useStore } from '../../store';
import { GOAL_MARKERS, goalMarkerOf } from '../../types';
import { SegmentedControl, type Choice } from './Segmented';

const CHECKED_OFF: Choice<boolean>[] = [
  { id: false, label: 'Stays put' },
  { id: true, label: 'Rises to the top' },
];

const MEETING_TIMES: Choice<boolean>[] = [
  { id: false, label: 'Shown' },
  { id: true, label: 'Hidden' },
];

function Capacity() {
  const dayHours = useStore((s) => s.data.settings.dayHours);
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const n = Number(e.target.value);
    if (n >= 1 && n <= 16) useStore.getState().setDayHours(n === DEFAULT_DAY_HOURS ? undefined : n);
  };
  return (
    <label className="cap-row">
      <span>Hours of work in a weekday</span>
      <input
        className="cap-input"
        type="number"
        min={1}
        max={16}
        step={0.5}
        value={dayHours ?? DEFAULT_DAY_HOURS}
        onChange={onChange}
      />
    </label>
  );
}

/** How the planner shows goals, a day's hours, checked-off to-dos and meetings. */
export function PreferenceGroups() {
  const settings = useStore((s) => s.data.settings);
  return (
    <>
      <div className="settings-group">
        <div className="panel-title">Goal labels</div>
        <SegmentedControl
          label="How items show their goal"
          choices={GOAL_MARKERS}
          value={goalMarkerOf(settings.goalMarker)}
          pick={(id) => useStore.getState().setGoalMarker(id)}
        />
      </div>
      <div className="settings-group">
        <div className="panel-title">Capacity</div>
        <Capacity />
      </div>
      <div className="settings-group">
        <div className="panel-title">Checked off</div>
        <SegmentedControl
          label="Where a to-do goes when it is checked off"
          choices={CHECKED_OFF}
          value={!!settings.doneToTop}
          pick={(id) => useStore.getState().setDoneToTop(id)}
        />
      </div>
      <div className="settings-group">
        <div className="panel-title">Meeting times</div>
        <SegmentedControl
          label="Whether imported meetings show their time"
          choices={MEETING_TIMES}
          value={!!settings.hideMeetingTimes}
          pick={(id) => useStore.getState().setHideMeetingTimes(id)}
        />
      </div>
    </>
  );
}
