// Finds the decisions a click or a key makes in the review panel, from the data attributes of the
// suggestion row, the packet and the button it happened in.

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

const isTyping = (target: Element): boolean => target.closest('textarea, input') !== null;

/** Returns Accept all's decisions: accepted, for each suggestion in the packet that is still open.
 *  An open suggestion's row still has its buttons. */
const acceptAllIn = (packet: Element | null): readonly DecisionTarget[] =>
  [...(packet?.querySelectorAll<HTMLElement>('[data-suggestion]') ?? [])].flatMap((row) => {
    const target =
      row.querySelector('[data-decision]') === null ? undefined : targetOf(row, 'accepted');
    return target === undefined ? [] : [target];
  });

/** Returns the decisions a click makes: one for a decision button, or one for each open suggestion
 *  in the packet for its Accept all button. */
export const decisionsFromClick = (target: Element): readonly DecisionTarget[] => {
  if (target.closest('[data-accept-all]') !== null)
    return acceptAllIn(target.closest('[data-packet]'));
  const one = decisionFromClick(target);
  return one === undefined ? [] : [one];
};

/** Returns the decisions a key makes: a, d or l in a suggestion row, or A (shift-a) anywhere in a
 *  packet for Accept all. Keys typed in a field make none. */
export const decisionsFromKey = (target: Element, key: string): readonly DecisionTarget[] => {
  if (isTyping(target)) return [];
  if (key === 'A') return acceptAllIn(target.closest('[data-packet]'));
  const one = decisionFromKey(target, key);
  return one === undefined ? [] : [one];
};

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
