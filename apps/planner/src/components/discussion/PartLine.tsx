import type { LinkTarget, ParentTarget, Part, PartValue } from '../../discussion/packet';
import { asWords, readableValue } from '../../discussion/readable';

const linkKey = (target: LinkTarget, index: number): string => `${target.kind} ${String(index)}`;

/** Marks a link: an arrow to a part's number, ✓ for something the person has, or nothing for a
 *  point of an earlier packet. */
function LinkMark({ target }: { target: LinkTarget }) {
  switch (target.kind) {
    case 'part': {
      return (
        <span className="part-link">
          {' '}
          → <span className="part-number">{target.number}</span>
        </span>
      );
    }
    case 'known': {
      return <span className="part-link"> ✓</span>;
    }
    case 'point': {
      return null;
    }
  }
}

/** A value's words with its links: each link's name with its mark, or the value with the marks of
 *  the names it holds after it. */
function ValueWords({ value }: { value: PartValue }) {
  if (typeof value.value !== 'object')
    return (
      <>
        {readableValue(value.value)}
        {value.links.map((target, index) => (
          <LinkMark key={linkKey(target, index)} target={target} />
        ))}
      </>
    );
  return value.value.map((link, index) => (
    <span key={link.id}>
      {index > 0 && '; '}
      {link.name}
      <LinkMark target={value.links[index] ?? { kind: 'point', name: link.name }} />
    </span>
  ));
}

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
    case 'named':
    case 'point': {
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
          <ValueWords value={value} />
          {value.quote === undefined && <span className="visually-hidden"> (inferred)</span>}
        </span>
      ))}
    </span>
  );
}
