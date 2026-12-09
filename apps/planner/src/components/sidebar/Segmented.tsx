// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
export interface Choice<T> {
  id: T;
  label: string;
}

const activeClass = (_id: unknown, active: boolean) => (active ? 'active' : '');

/** Renders a row of buttons for choosing one value of a setting; the chosen one is marked active. */
export function SegmentedControl<T extends string | boolean>({
  label,
  choices,
  value,
  pick,
  classFor = activeClass,
}: {
  label: string;
  choices: readonly Choice<T>[];
  value: T;
  pick: (id: T) => void;
  classFor?: (id: T, active: boolean) => string;
}) {
  return (
    <div className="theme-seg" role="group" aria-label={label}>
      {choices.map((c) => (
        <button
          key={String(c.id)}
          className={classFor(c.id, c.id === value)}
          onClick={() => pick(c.id)}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
