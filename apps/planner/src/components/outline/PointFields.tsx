// A placed point's tag and values (EPIC.md Phase 4, "Sources and the outline"). The tag sits after the
// point's words; the values sit under them, one a row, each field named in words. A link shows the
// name its point or goal has now, and opens the page where it lives.

import { parseDocument, type PointLink, type PointValue } from '../../agent/blocks';
import { asWords, readableValue } from '../../discussion/readable';
import { nameOfLink, pageOfLink } from '../../outline/links';
import { useStore } from '../../store';
import './outline.css';

export function PointTag({ tag }: { tag: string }) {
  return <span className="point-tag">#{tag}</span>;
}

function LinkButton({ link }: { link: PointLink }) {
  const name = useStore((s) => nameOfLink(parseDocument(s.data), link));
  const page = useStore((s) => pageOfLink(parseDocument(s.data), link.id));
  const open = () => {
    if (page !== undefined) useStore.getState().setView({ name: 'list', listId: page.id });
  };
  return (
    <button type="button" className="point-link" disabled={page === undefined} onClick={open}>
      {name}
    </button>
  );
}

function Value({ value }: { value: PointValue }) {
  if (typeof value !== 'object') return readableValue(value);
  return value.map((link, index) => (
    <span key={link.id}>
      {index > 0 && '; '}
      <LinkButton link={link} />
    </span>
  ));
}

export function PointValues({ values }: { values: Readonly<Record<string, PointValue>> }) {
  return (
    <dl className="point-values">
      {Object.entries(values).map(([field, value]) => (
        <div key={field} className="point-value">
          <dt>{asWords(field)}</dt>
          <dd>
            <Value value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
