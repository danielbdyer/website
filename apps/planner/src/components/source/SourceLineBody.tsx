// A line in a day that opens a source (EPIC.md Phase 4, "Sources and the outline"). It names the
// source and says how many parts it has and who it came from, so the day holds one short line where
// the whole would have been.

import { describeSourceLine } from '../../source/source';
import { useStore } from '../../store';
import type { Item } from '../block/item';
import './source.css';

export function SourceLineBody({ item }: { item: Item }) {
  const page = useStore((s) => s.data.lists.find((one) => one.id === item.block.page));
  const about =
    page?.source === undefined ? '' : describeSourceLine(page.source, page.items.length);
  const open = () => {
    if (page !== undefined) useStore.getState().setView({ name: 'list', listId: page.id });
  };
  return (
    <div className="block-body source-line">
      <button
        type="button"
        className="source-line-open"
        disabled={page === undefined}
        onClick={open}
      >
        <span aria-hidden="true">↗ </span>
        {page?.name ?? 'This source is no longer in the planner'}
      </button>
      {about !== '' && <span className="source-line-about">{about}</span>}
    </div>
  );
}
