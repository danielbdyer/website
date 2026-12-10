// Turns the person's answer to a packet into one decision for each part still open (EPIC.md Phase 4,
// "Parts start ticked"). The review panel and the relay both use it, so an answer means the same
// thing from either. Pure.

import { openSuggestions } from './review';
import type { DecisionKind, Discussion } from './types';

/** The person's answer to a packet: take it, with the ids of any parts dropped, or put it off. */
export type Answer =
  | { readonly kind: 'take'; readonly dropped: readonly string[] }
  | { readonly kind: 'later' };

export interface PartDecision {
  readonly suggestion: string;
  readonly kind: DecisionKind;
}

const kindFor = (answer: Answer, suggestion: string): DecisionKind => {
  if (answer.kind === 'later') return 'later';
  return answer.dropped.includes(suggestion) ? 'declined' : 'accepted';
};

/** Returns a decision for each open part. Taking the packet accepts each part and declines each one
 *  dropped. Putting it off puts each part off. A dropped id that is not an open part changes
 *  nothing. */
export const decisionsFor = (open: readonly string[], answer: Answer): readonly PartDecision[] =>
  open.map((suggestion) => ({ suggestion, kind: kindFor(answer, suggestion) }));

/** Returns the ids of a packet's parts that need a decision now, in the packet's order. */
export const openParts = (
  discussion: Discussion,
  comment: string,
  now: string,
): readonly string[] => {
  const open = new Set(openSuggestions(discussion, now).map(({ id }) => id));
  const packet = discussion.comments.find(({ id }) => id === comment);
  return (packet?.suggestions ?? []).flatMap(({ id }) => (open.has(id) ? [id] : []));
};

/** Returns the words on the button that takes a packet, from how many parts are open and how many
 *  of them are dropped. */
export const takeLabel = (open: number, dropped: number): string => {
  if (open === 1) return dropped === 0 ? 'Accept' : 'Decline';
  if (dropped === 0) return 'Accept all';
  if (dropped >= open) return 'Decline all';
  return `Accept ${String(open - dropped)}, decline ${String(dropped)}`;
};
