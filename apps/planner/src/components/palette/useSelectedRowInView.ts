// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect, type RefObject } from 'react';

/** Keeps the selected row in view while the person arrows through the list. */
export function useSelectedRowInView(
  list: RefObject<HTMLDivElement | null>,
  index: number,
  rows: readonly unknown[],
): void {
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [list, index, rows]);
}
