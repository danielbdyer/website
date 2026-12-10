import { useState, type ChangeEvent } from 'react';
import { takeLabel } from '../../discussion/answer';
import { latestDecision } from '../../discussion/fold';
import type { PacketDrawing } from '../../discussion/packet';
import { openSuggestions } from '../../discussion/review';
import type { Discussion } from '../../discussion/types';
import { droppedIn } from './decisions';
import { MarkedQuote } from './MarkedQuote';
import { SuggestionRow } from './SuggestionRow';

/** A packet as a card. It shows the person's words with each part's quote marked, a chip for each
 *  part, the agent's question, and a take button and a later button. Every open part starts ticked.
 *  The take button counts the parts the person unticked to say what taking will do. The panel
 *  handles both buttons by their data attribute. */
export function PacketView({
  discussion,
  drawing,
  now,
}: {
  discussion: Discussion;
  drawing: PacketDrawing;
  now: string;
}) {
  const [dropped, setDropped] = useState(0);
  const open = new Set(openSuggestions(discussion, now).map(({ id }) => id));
  const openCount = drawing.parts.filter(({ suggestion }) => open.has(suggestion.id)).length;
  const handleChange = (event: ChangeEvent<HTMLDivElement>) => {
    setDropped(droppedIn(event.currentTarget).length);
  };
  return (
    <div className="packet" data-packet data-discussion={discussion.id} onChange={handleChange}>
      {drawing.blocks.map((block) => (
        <MarkedQuote key={block.block} block={block} />
      ))}
      <ul className="suggestion-list">
        {drawing.parts.map((part) => (
          <SuggestionRow
            key={part.suggestion.id}
            part={part}
            open={open.has(part.suggestion.id)}
            decision={latestDecision(discussion, part.suggestion.id)?.kind}
          />
        ))}
      </ul>
      {drawing.question !== '' && <p className="discussion-text">{drawing.question}</p>}
      {openCount > 0 && (
        <span className="packet-answer">
          <button
            type="button"
            className="ghost-btn small"
            data-answer="take"
            aria-keyshortcuts="Shift+A"
          >
            {takeLabel(openCount, Math.min(dropped, openCount))} <kbd aria-hidden="true">⇧A</kbd>
          </button>
          <button
            type="button"
            className="ghost-btn small"
            data-answer="later"
            aria-keyshortcuts="l"
          >
            Later <kbd aria-hidden="true">l</kbd>
          </button>
        </span>
      )}
    </div>
  );
}
