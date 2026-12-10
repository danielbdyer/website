// Finds the decision a click or a key makes in the review panel, from the data attributes of the
// suggestion row and button it happened in.

import type { DecisionKind } from '../../discussion/types';
import { DECISION_KEYS } from './state';

export interface DecisionTarget {
  readonly row: HTMLElement;
  readonly discussion: string;
  readonly suggestion: string;
  readonly kind: DecisionKind;
}

const isDecisionKind = (value: string | undefined): value is DecisionKind =>
  value === 'accepted' || value === 'declined' || value === 'later';

const targetOf = (
  row: HTMLElement | null,
  kind: string | undefined,
): DecisionTarget | undefined => {
  const { discussion, suggestion } = row?.dataset ?? {};
  if (row === null || discussion === undefined || suggestion === undefined || !isDecisionKind(kind))
    return undefined;
  return { row, discussion, suggestion, kind };
};

/** Returns the decision a click on a decision button makes. */
export const decisionFromClick = (target: Element): DecisionTarget | undefined => {
  const button = target.closest<HTMLElement>('[data-decision]');
  return targetOf(
    button?.closest<HTMLElement>('[data-suggestion]') ?? null,
    button?.dataset.decision,
  );
};

/** Returns the decision a key pressed in a suggestion row makes: a, d or l. Keys typed in a field
 *  make none. */
export const decisionFromKey = (target: Element, key: string): DecisionTarget | undefined =>
  target.closest('textarea, input') === null
    ? targetOf(target.closest<HTMLElement>('[data-suggestion]'), DECISION_KEYS[key])
    : undefined;

const firstButton = (row: Element | undefined): HTMLElement | null =>
  row?.querySelector<HTMLElement>('[data-decision]') ?? null;

/** Moves focus to the next suggestion that needs a decision, once the panel has rendered. */
export const focusNextSuggestion = (row: HTMLElement): void => {
  const panel = row.closest('.discussion-panel');
  const rows = [...(panel?.querySelectorAll('[data-suggestion]') ?? [])];
  const after = [...rows.slice(rows.indexOf(row) + 1), ...rows.slice(0, rows.indexOf(row) + 1)];
  requestAnimationFrame(() => {
    after
      .map(firstButton)
      .find((button) => button?.isConnected === true)
      ?.focus();
  });
};
