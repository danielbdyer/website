// Finds what a click or a key in the review panel does to a packet, from the data attributes of the
// packet, its buttons and its parts. Each open part has a checkbox, ticked from the start. Taking
// the packet accepts the ticked parts and declines the rest (src/discussion/answer.ts).

import { decisionsFor, type Answer } from '../../discussion/answer';
import type { DecisionKind } from '../../discussion/types';

export interface PanelDecision {
  readonly discussion: string;
  readonly suggestion: string;
  readonly kind: DecisionKind;
}

/** A packet the person answered, with the decision for each of its open parts. */
export interface PacketAnswer {
  readonly packet: HTMLElement;
  readonly decisions: readonly PanelDecision[];
}

type Action = Answer['kind'];

const isAction = (value: string | undefined): value is Action =>
  value === 'take' || value === 'later';

/** The key that answers the packet holding focus: shift-a takes it, l puts it off. */
const ANSWER_KEYS: Readonly<Record<string, Action>> = { A: 'take', l: 'later' };

const isTyping = (target: Element): boolean =>
  target.closest('textarea, input:not([type="checkbox"])') !== null;

const checkboxesIn = (packet: Element): readonly HTMLInputElement[] => [
  ...packet.querySelectorAll<HTMLInputElement>('input[data-tick]'),
];

/** Returns the ids of the packet's open parts that the person unticked. */
export const droppedIn = (packet: Element): readonly string[] =>
  checkboxesIn(packet).flatMap((box) => (box.checked ? [] : [box.value]));

const answerIn = (packet: HTMLElement, action: Action): PacketAnswer => {
  const open = checkboxesIn(packet).map((box) => box.value);
  const answer: Answer =
    action === 'later' ? { kind: 'later' } : { kind: 'take', dropped: droppedIn(packet) };
  const discussion = packet.dataset.discussion ?? '';
  return {
    packet,
    decisions: decisionsFor(open, answer).map((decision) => ({ discussion, ...decision })),
  };
};

/** Returns the packet holding focus, or else the first packet in the panel with an open part. */
const packetOf = (target: Element): HTMLElement | undefined =>
  target.closest<HTMLElement>('[data-packet]') ??
  [
    ...(target.closest('.discussion-panel')?.querySelectorAll<HTMLElement>('[data-packet]') ?? []),
  ].find((packet) => checkboxesIn(packet).length > 0);

/** Returns the answer a click on a packet's Take or Later button makes. */
export const answerFromClick = (target: Element): PacketAnswer | undefined => {
  const action = target.closest<HTMLElement>('[data-answer]')?.dataset.answer;
  const packet = target.closest<HTMLElement>('[data-packet]');
  return isAction(action) && packet !== null ? answerIn(packet, action) : undefined;
};

/** Returns the answer a key makes: shift-a takes the packet, l puts it off. Keys typed in a field
 *  make none. */
export const answerFromKey = (target: Element, key: string): PacketAnswer | undefined => {
  const action = ANSWER_KEYS[key];
  const packet = isTyping(target) ? undefined : packetOf(target);
  return action === undefined || packet === undefined ? undefined : answerIn(packet, action);
};

/** Returns the checkbox a number key ticks or unticks: that part of the packet holding focus. */
export const checkboxFromKey = (target: Element, key: string): HTMLInputElement | undefined => {
  const packet = isTyping(target) || !/^[1-8]$/u.test(key) ? undefined : packetOf(target);
  return packet === undefined
    ? undefined
    : checkboxesIn(packet).find((box) => box.dataset.part === key);
};

const takeButton = (packet: Element): HTMLElement | null =>
  packet.querySelector<HTMLElement>('[data-answer="take"]');

/** Moves focus to the next packet with an open part, once the panel has rendered. */
export const focusNextPacket = (packet: HTMLElement): void => {
  const panel = packet.closest('.discussion-panel');
  const packets = [...(panel?.querySelectorAll('[data-packet]') ?? [])];
  const at = packets.indexOf(packet) + 1;
  const after = [...packets.slice(at), ...packets.slice(0, at)];
  requestAnimationFrame(() => {
    after
      .map(takeButton)
      .find((button) => button?.isConnected === true)
      ?.focus();
  });
};
