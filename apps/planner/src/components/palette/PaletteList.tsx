// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { MouseEvent, RefObject } from 'react';
import type { Entry } from '../../search';
import { Highlight } from './Highlight';
import { Icon } from './icons';
import { rowId, type RowGroup } from './rows';

/** Returns the row number of the result the pointer is on, if any. */
const rowUnder = (event: MouseEvent<HTMLElement>): number | undefined => {
  const row = (event.target as Element).closest<HTMLElement>('[data-row]')?.dataset.row;
  return row == null ? undefined : Number(row);
};

interface RowProps {
  readonly entry: Entry;
  readonly row: number;
  readonly selected: boolean;
  readonly query: string;
}

function PaletteRow({ entry, row, selected, query }: RowProps) {
  const className = `palette-row${selected ? ' sel' : ''}${entry.done ? ' done' : ''}`;
  return (
    <div
      id={rowId(entry)}
      role="option"
      aria-selected={selected}
      data-row={row}
      className={className}
    >
      <span className="palette-icon">
        <Icon name={entry.icon} />
      </span>
      <span className="palette-title">
        <Highlight text={entry.title} query={query} />
      </span>
      {entry.where ? <span className="palette-where">{entry.where}</span> : null}
    </div>
  );
}

interface Props {
  readonly ref: RefObject<HTMLDivElement | null>;
  readonly groups: readonly RowGroup[];
  readonly query: string;
  readonly index: number;
  /** Called with a row's number when the pointer moves onto it. */
  readonly onPoint: (row: number) => void;
  /** Called with a row's number when it is clicked. */
  readonly onChoose: (row: number) => void;
}

/** The results, grouped by section. One handler on the list serves every row. */
export function PaletteList({ ref, groups, query, index, onPoint, onChoose }: Props) {
  const point = (event: MouseEvent<HTMLElement>) => {
    const row = rowUnder(event);
    if (row !== undefined && row !== index) onPoint(row);
  };
  const choose = (event: MouseEvent<HTMLElement>) => {
    const row = rowUnder(event);
    if (row !== undefined) onChoose(row);
  };
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- the keyboard works through the search field, which points to the selected row (aria-activedescendant); the list answers only the pointer
    <div
      className="palette-list"
      id="palette-list"
      role="listbox"
      ref={ref}
      onMouseMove={point}
      onClick={choose}
    >
      {groups.length === 0 ? (
        <div className="palette-empty">Nothing matches “{query.trim()}”.</div>
      ) : null}
      {groups.map((group) => (
        <div key={group.section} className="palette-group">
          <div className="menu-label">{group.section}</div>
          {group.rows.map(({ entry, row }) => (
            <PaletteRow
              key={entry.id}
              entry={entry}
              row={row}
              selected={row === index}
              query={query}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
