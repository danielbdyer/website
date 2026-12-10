// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.

/** The keys the palette answers to. */
export function PaletteFoot() {
  return (
    <div className="palette-foot">
      <span>
        <kbd className="key">↑</kbd>
        <kbd className="key">↓</kbd> move
      </span>
      <span>
        <kbd className="key">↵</kbd> open
      </span>
      <span>
        <kbd className="key">esc</kbd> close
      </span>
    </div>
  );
}
