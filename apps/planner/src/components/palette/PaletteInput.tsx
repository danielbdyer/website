// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { KeyboardEvent } from 'react';

interface Props {
  readonly query: string;
  /** The id of the selected row, which the field points to for a screen reader. */
  readonly activeId: string | undefined;
  readonly onType: (query: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** The palette's search field, with its icon and the key that closes it. */
export function PaletteInput({ query, activeId, onType, onKeyDown }: Props) {
  return (
    <div className="palette-input-row">
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="7" cy="7" r="4.3" />
        <path d="M10.3 10.3 13.5 13.5" />
      </svg>
      <input
        className="palette-input"
        // eslint-disable-next-line jsx-a11y/no-autofocus -- ⌘K opens the palette to type in it; Modal keeps the focus a field asks for as it mounts
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={activeId}
        aria-autocomplete="list"
        placeholder="Search this week, pages, journals, past weeks…"
        value={query}
        onChange={(event) => onType(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <kbd className="key">esc</kbd>
    </div>
  );
}
