// The two event kinds that record what the planner showed and what the person opened (D-012).

import type { NewEvent } from '../log/events';

export const SHOWN_AND_OPENED_KINDS = ['retrieval.surfaced', 'planner.opened'] as const;
export type ShownOrOpenedEvent = Extract<
  NewEvent,
  { readonly kind: (typeof SHOWN_AND_OPENED_KINDS)[number] }
>;

export const isShownOrOpened = (event: NewEvent): event is ShownOrOpenedEvent =>
  (SHOWN_AND_OPENED_KINDS as readonly string[]).includes(event.kind);
