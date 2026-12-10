import { readableValues } from '../../discussion/readable';
import type { DecisionKind, Suggestion } from '../../discussion/types';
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

/** One suggestion, with its decision or the buttons that make one. The agent's sentence comes first,
 *  with the values that accepting it records on a line under it. A suggestion with no sentence shows
 *  its values alone. The panel reads the row's data attributes to handle a click on a button, or the
 *  key a, d or l pressed on one. */
export function SuggestionRow({
  discussion,
  suggestion,
  decision,
}: {
  discussion: string;
  suggestion: Suggestion;
  decision: DecisionKind | undefined;
}) {
  const open = decision === undefined || decision === 'later';
  return (
    <li className="suggestion-row" data-discussion={discussion} data-suggestion={suggestion.id}>
      <span className="suggestion-text">
        {suggestion.sentence ?? readableValues(suggestion)}
        {suggestion.sentence === undefined ? null : (
          <span className="suggestion-values">{readableValues(suggestion)}</span>
        )}
      </span>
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
