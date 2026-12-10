import { latestDecision } from '../../discussion/fold';
import type { PacketDrawing } from '../../discussion/packet';
import type { Discussion } from '../../discussion/types';
import { MarkedQuote } from './MarkedQuote';
import { SuggestionRow } from './SuggestionRow';

/** A packet as a card: the person's words with each part's quote marked, a chip for each part with
 *  its own decision, the agent's question and Accept all. The panel handles
 *  Accept all by the packet's data attribute, as it handles each part's buttons. */
export function PacketView({
  discussion,
  drawing,
}: {
  discussion: Discussion;
  drawing: PacketDrawing;
}) {
  const decisions = drawing.parts.map(
    ({ suggestion }) => latestDecision(discussion, suggestion.id)?.kind,
  );
  const open = decisions.filter((kind) => kind === undefined || kind === 'later').length;
  return (
    <div className="packet" data-packet>
      {drawing.blocks.map((block) => (
        <MarkedQuote key={block.block} block={block} />
      ))}
      <ul className="suggestion-list">
        {drawing.parts.map((part, index) => (
          <SuggestionRow
            key={part.suggestion.id}
            discussion={discussion.id}
            part={part}
            decision={decisions[index]}
          />
        ))}
      </ul>
      {drawing.question !== '' && <p className="discussion-text">{drawing.question}</p>}
      {open > 1 && (
        <button
          type="button"
          className="ghost-btn small packet-accept-all"
          data-accept-all
          aria-keyshortcuts="Shift+A"
        >
          Accept all <kbd aria-hidden="true">⇧A</kbd>
        </button>
      )}
    </div>
  );
}
