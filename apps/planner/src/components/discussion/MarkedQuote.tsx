import type { MarkedBlock } from '../../discussion/packet';

/** A block's text with the words each part of a packet quotes marked by the part's number. */
export function MarkedQuote({ block }: { block: MarkedBlock }) {
  return (
    <blockquote className="discussion-quote">
      {block.spans.map(({ start, text, parts }) =>
        parts.length === 0 ? (
          <span key={start}>{text}</span>
        ) : (
          <mark key={start} className="packet-mark">
            {text}
            <sup className="packet-mark-parts">{parts.join(',')}</sup>
          </mark>
        ),
      )}
    </blockquote>
  );
}
