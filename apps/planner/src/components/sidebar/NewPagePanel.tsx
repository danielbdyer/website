// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { isEnter } from '../../keys';
import { classes } from './classes';
import { Icon } from './Icon';
import { PANEL_KINDS } from './kinds';
import type { NewPagePanel as Panel } from './panel';

/** Renders the kinds of page (and folder) to choose from, with the chosen one marked. */
function PanelKinds({ panel }: { panel: Panel }) {
  return (
    <div className="panel-kinds">
      {PANEL_KINDS.map((k) => (
        <button
          key={k.id}
          className={classes('panel-kind', panel.kind === k.id && 'sel')}
          onClick={() => panel.setKind(k.id)}
        >
          <Icon name={k.icon} />
          <span className="pk-label">{k.label}</span>
          <span className="pk-desc">{k.desc}</span>
        </button>
      ))}
    </div>
  );
}

export function NewPagePanel({ panel }: { panel: Panel }) {
  return (
    <div
      className={classes('new-page-panel', panel.closing && 'closing')}
      style={{ top: panel.top }}
    >
      <div className="panel-title">New page</div>
      <PanelKinds panel={panel} />
      {/* The kind is chosen first, then the name. The name field is focused so typing works at once. */}
      <label className="panel-name">
        <span className="panel-name-hint">…let's give it a name</span>
        <input
          className="text-field panel-name-input"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the panel opens because the person asked for a new page, and its name is what they type next
          autoFocus
          placeholder={panel.kind === 'folder' ? 'Folder name' : 'Page name'}
          value={panel.name}
          onChange={(e) => panel.setName(e.target.value)}
          onKeyDown={(e) => {
            if (isEnter(e)) panel.create();
          }}
        />
      </label>
      <div className="panel-foot">
        <button className="ghost-btn" onClick={panel.close}>
          Cancel
        </button>
        <button className="primary-btn small" disabled={!panel.name.trim()} onClick={panel.create}>
          Create
        </button>
      </div>
    </div>
  );
}
