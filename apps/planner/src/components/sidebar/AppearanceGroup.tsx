// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import { ACCENTS, isHexColor } from './accents';
import { classes } from './classes';
import { DEFAULT_LOOK, LOOKS } from './looks';
import { SegmentedControl } from './Segmented';
import { THEMES } from './themes';

/** A look's button carries the look's own class as well as its state. */
const lookClass = (id: string, active: boolean) => classes('look-' + id, active && 'active');

function Swatches() {
  const accent = useStore((s) => s.data.settings.accent);
  const custom = isHexColor(accent);
  const setAccent = (id: string) => useStore.getState().setAccent(id);
  const presetColor = ACCENTS.find((a) => a.id === accent)?.color ?? '#5b5bd6';
  return (
    <div className="swatches" role="group" aria-label="Accent color">
      {ACCENTS.map((a) => (
        <button
          key={a.id}
          className={classes('swatch', accent === a.id && 'active')}
          style={{ background: a.color }}
          aria-label={a.id}
          onClick={() => setAccent(a.id)}
        />
      ))}
      {/* Any color: the native picker sits invisibly over a rainbow swatch, which takes the chosen color once set. */}
      <span
        className={classes('swatch custom', custom && 'active')}
        style={custom ? { background: accent } : undefined}
        title="Custom color"
      >
        <input
          type="color"
          aria-label="Custom accent color"
          value={custom ? accent : presetColor}
          onInput={(e) => setAccent(e.currentTarget.value)}
        />
      </span>
    </div>
  );
}

export function AppearanceGroup() {
  const look = useStore((s) => s.data.settings.look);
  const theme = useStore((s) => s.data.settings.theme);
  return (
    <div className="settings-group">
      <div className="panel-title">Appearance</div>
      <Swatches />
      <SegmentedControl
        label="Look"
        choices={LOOKS}
        value={look ?? DEFAULT_LOOK}
        pick={(id) => useStore.getState().setLook(id)}
        classFor={lookClass}
      />
      <SegmentedControl
        label="Theme"
        choices={THEMES}
        value={theme}
        pick={(id) => useStore.getState().setTheme(id)}
      />
    </div>
  );
}
