import type { LinkTarget, ParentTarget, Part, PartValue } from '../../discussion/packet';
import { asWords, readableValue } from '../../discussion/readable';

const linkKey = (target: LinkTarget): string =>
  target.kind === 'part' ? `part ${target.number}` : `known ${target.known.name}`;

const valueClass = (value: PartValue): string =>
  value.quote === undefined ? 'part-value inferred' : 'part-value';

/** What a value came from, for its title: the person's words, or that it is inferred. */
const valueSource = (value: PartValue): string =>
  value.quote === undefined ? 'Inferred' : `From “${value.quote}”`;

/** The point a part sits under, when it is not shown by the part's place in the packet. */
function ParentNote({ parent }: { parent: ParentTarget }) {
  switch (parent.kind) {
    case 'part': {
      return (
        <span className="part-parent">
          under <span className="part-number">{parent.number}</span>
        </span>
      );
    }
    case 'known': {
      return <span className="part-parent">under {parent.known.name} ✓</span>;
    }
    case 'named': {
      return <span className="part-parent">under {parent.name}</span>;
    }
    case 'top': {
      return <span className="part-parent">to the top</span>;
    }
  }
}

/** One part of a packet as a chip: its number, its tag, the agent's confidence, the point it sits
 *  under and its values. A plain point shows its words alone. A value the agent inferred is dotted.
 *  A value that links to another part shows an arrow to that part's number; one that links to
 *  something the person has shows ✓. */
export function PartLine({ part }: { part: Part }) {
  const { number, suggestion, values, existing, parent } = part;
  const { confidence, tag } = suggestion;
  return (
    <span className="part-line">
      <span className="part-number">{number}</span>
      {tag !== undefined && <span className="part-tag">{asWords(tag)}</span>}
      {confidence !== undefined && (
        <span className="part-confidence">{Math.round(confidence * 100)}%</span>
      )}
      {parent !== undefined && <ParentNote parent={parent} />}
      {existing !== undefined && <span className="part-existing">✓ updates what you have</span>}
      {values.map((value) => (
        <span key={value.field} className={valueClass(value)} title={valueSource(value)}>
          {tag !== undefined && <span className="part-field">{asWords(value.field)}</span>}{' '}
          {readableValue(value.value)}
          {value.links.map((target) => (
            <span key={linkKey(target)} className="part-link">
              {' '}
              {target.kind === 'part' ? (
                <>
                  → <span className="part-number">{target.number}</span>
                </>
              ) : (
                '✓'
              )}
            </span>
          ))}
          {value.quote === undefined && <span className="visually-hidden"> (inferred)</span>}
        </span>
      ))}
    </span>
  );
}
