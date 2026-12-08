// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useState } from 'react';

/** A short list that opens under the text as something is typed (the slash menu, the goal picker). */
export interface Picker<T> {
  /** What has been typed for it; null while it is closed. */
  readonly query: string | null;
  /** The highlighted option. */
  readonly index: number;
  readonly options: readonly T[];
  /** Open, and something to choose from. */
  readonly open: boolean;
  /** Open on `query`, or follow it as it is typed; `fromTop` puts the highlight back on the first option. */
  readonly show: (query: string, fromTop: boolean) => void;
  readonly hide: () => void;
  /** Move the highlight a place down (1) or up (-1), round from the ends. */
  readonly step: (delta: 1 | -1) => void;
}

export function usePicker<T>(match: (query: string) => T[]): Picker<T> {
  const [query, setQuery] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const options = query === null ? [] : match(query);
  return {
    query,
    index,
    options,
    open: query !== null && options.length > 0,
    show: (next, fromTop) => {
      setQuery(next);
      if (fromTop) setIndex(0);
    },
    hide: () => setQuery(null),
    step: (delta) => setIndex((i) => (i + delta + options.length) % options.length),
  };
}
