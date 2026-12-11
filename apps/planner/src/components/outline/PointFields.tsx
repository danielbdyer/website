// A placed point's tag and values (EPIC.md Phase 4, "Sources and the outline"). The tag sits after the
// point's words; the values sit under them, one a row, each field named in words.

import { asWords, readableValue } from '../../discussion/readable';
import './outline.css';

export function PointTag({ tag }: { tag: string }) {
  return <span className="point-tag">#{tag}</span>;
}

export function PointValues({ values }: { values: Readonly<Record<string, string | number>> }) {
  return (
    <dl className="point-values">
      {Object.entries(values).map(([field, value]) => (
        <div key={field} className="point-value">
          <dt>{asWords(field)}</dt>
          <dd>{readableValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
