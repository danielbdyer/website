import type { Part } from '../../discussion/packet';
import type { DecisionKind } from '../../discussion/types';
import { PartLine } from './PartLine';
import { DECISION_LABELS } from './state';

const CHOICES: readonly {
  readonly kind: DecisionKind;
  readonly key: string;
  readonly label: string;
}[] = [
  { kind: 'accepted', key: 'a', label: 'Accept' },
  { kind: 'declined', key: 'd', label: 'Decline' },
  { kind: 'later', key: 'l', label: 'Later' },
];

/** One suggestion, a part of the packet above it: its tag and the values that accepting it records,
 *  with its decision or the buttons that make one. The panel reads the row's data attributes to
 *  handle a click on a button, or the key a, d or l pressed on one. */
export function SuggestionRow({
  discussion,
  part,
  decision,
}: {
  discussion: string;
  part: Part;
  decision: DecisionKind | undefined;
}) {
  const open = decision === undefined || decision === 'later';
  return (
    <li
      className="suggestion-row"
      data-discussion={discussion}
      data-suggestion={part.suggestion.id}
    >
      <PartLine part={part} />
      {open ? (
        <span className="suggestion-choices">
          {CHOICES.map(({ kind, key, label }) => (
            <button
              key={kind}
              type="button"
              className="ghost-btn small"
              data-decision={kind}
              aria-keyshortcuts={key}
            >
              {label} <kbd aria-hidden="true">{key}</kbd>
            </button>
          ))}
        </span>
      ) : (
        <span className="suggestion-decision">
          {decision === undefined ? '' : DECISION_LABELS[decision]}
        </span>
      )}
    </li>
  );
}
