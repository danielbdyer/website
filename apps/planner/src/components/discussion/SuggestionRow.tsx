import type { Part } from '../../discussion/packet';
import type { Decision } from '../../discussion/types';
import { PartLine } from './PartLine';
import { DECISION_LABELS } from './state';

/** One suggestion, a part of the packet above it: its tag and the values that accepting it records.
 *  An open part has a checkbox, ticked from the start, and the whole part is its label. A part the
 *  person has decided shows the decision, and a revised part their words. A part under another part
 *  of the packet is indented under it. The panel reads the checkbox's data attributes when the
 *  packet is taken. The part's number key ticks or unticks its checkbox. */
export function SuggestionRow({
  part,
  open,
  decision,
}: {
  part: Part;
  open: boolean;
  decision: Decision | undefined;
}) {
  return (
    <li className="suggestion-row" data-suggestion={part.suggestion.id} data-depth={part.depth}>
      {open ? (
        <label className="part-choice">
          <input
            type="checkbox"
            className="part-tick"
            data-tick
            data-part={part.number}
            value={part.suggestion.id}
            defaultChecked
            aria-keyshortcuts={String(part.number)}
          />
          <PartLine part={part} />
        </label>
      ) : (
        <span className="part-choice decided">
          <PartLine part={part} />
          <span className="suggestion-decision">
            {decision === undefined ? '' : DECISION_LABELS[decision.kind]}
            {decision?.words !== undefined && `: “${decision.words}”`}
          </span>
        </span>
      )}
    </li>
  );
}
