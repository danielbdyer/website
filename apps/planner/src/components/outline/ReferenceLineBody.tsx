// A reference line (EPIC.md Phase 4, "Sources and the outline"): a point shown in a place where it
// doesn't live. It opens the page where the point lives, and names that page when its name differs.

import { parseDocument, plainText } from '../../agent/blocks';
import { pageHoldingPoint } from '../../outline/place';
import { useStore } from '../../store';
import type { Item } from '../block/item';
import './outline.css';

export function ReferenceLineBody({ item }: { item: Item }) {
  const id = item.block.point?.id ?? '';
  const page = useStore((s) => pageHoldingPoint(parseDocument(s.data), id));
  const name = plainText(item.block);
  const open = () => {
    if (page !== undefined) useStore.getState().setView({ name: 'list', listId: page.id });
  };
  return (
    <div className="block-body reference-line">
      <button
        type="button"
        className="reference-line-open"
        disabled={page === undefined}
        onClick={open}
      >
        <span aria-hidden="true">↗ </span>
        {name}
      </button>
      {page !== undefined && page.name !== name && (
        <span className="reference-line-about">on {page.name}</span>
      )}
    </div>
  );
}
