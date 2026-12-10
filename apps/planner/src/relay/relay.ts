// What the relay writes for the person and how it shows the review (EPIC.md Phase 4, "Reviewing from a
// session"). The relay is a device of the person's that a session runs. It writes only what the person
// answered in the session: a packet taken or put off, a reply, or a block they dictated. Each event is
// theirs. The log names `relay` as the device it came from. Pure; scripts/relay.ts sends the events.

import { applyEdit } from '../agent/edits';
import { decisionsFor, openParts, type Answer } from '../discussion/answer';
import { fail } from '../discussion/check';
import { findSchema, latestDecision } from '../discussion/fold';
import { drawPacket, goalNames, knownNames, renderPacket, type Part } from '../discussion/packet';
import { reviewQueue } from '../discussion/review';
import type { Comment, Discussion, DiscussionState } from '../discussion/types';
import {
  authored,
  changedEvent,
  discussionCommentedEvent,
  discussionDecidedEvent,
  retrievalSurfacedEvent,
  type NewEvent,
} from '../log/events';
import { diff } from '../log/ops';
import type { Projection } from '../log/project';
import { reviewRetrieval } from '../retrieval/review';
import { DAY_KEYS, type DayKey } from '../fabric/document';

/** The device id the relay connects as. */
export const RELAY_DEVICE = 'relay';

export type RelayCommand =
  | { readonly kind: 'queue' }
  | { readonly kind: 'take'; readonly discussion: string; readonly comment: string; readonly drop: readonly number[] }
  | { readonly kind: 'later'; readonly discussion: string; readonly comment: string }
  | { readonly kind: 'reply'; readonly discussion: string; readonly text: string }
  | { readonly kind: 'write'; readonly day: DayKey; readonly text: string };

const USAGE = [
  'queue',
  'take <discussion> <comment> [numbers of the parts to drop]',
  'later <discussion> <comment>',
  'reply <discussion> <text>',
  'write <day or today> <text>',
].join('\n  ');

const isDayKey = (word: string): word is DayKey => (DAY_KEYS as readonly string[]).includes(word);

const partNumber = (word: string): number =>
  /^[1-8]$/u.test(word) ? Number(word) : fail(`"${word}" is not a part number from 1 to 8.`);

const dayOf = (word: string | undefined, today: DayKey): DayKey => {
  if (word === 'today') return today;
  return word !== undefined && isDayKey(word)
    ? word
    : fail(`"${word ?? ''}" is not a day. Use today or one of: ${DAY_KEYS.join(', ')}.`);
};

const idOf = (word: string | undefined, what: string): string =>
  word === undefined || word === '' ? fail(`Give the ${what}'s id.`) : word;

const textOf = (words: readonly string[]): string =>
  words.join(' ').trim() || fail('Give the text to write.');

/** Reads a command from the words after the server's address. `today` is the day key a write to
 *  today goes to. */
export const parseCommand = (words: readonly string[], today: DayKey): RelayCommand => {
  const [kind, first, second, ...rest] = words;
  switch (kind) {
    case 'queue': {
      return { kind };
    }
    case 'take': {
      return {
        kind,
        discussion: idOf(first, 'discussion'),
        comment: idOf(second, 'packet'),
        drop: rest.map(partNumber),
      };
    }
    case 'later': {
      return { kind, discussion: idOf(first, 'discussion'), comment: idOf(second, 'packet') };
    }
    case 'reply': {
      return { kind, discussion: idOf(first, 'discussion'), text: textOf(words.slice(2)) };
    }
    case 'write': {
      return { kind, day: dayOf(words[1], today), text: textOf(words.slice(2)) };
    }
    default: {
      return fail(`Commands:\n  ${USAGE}`);
    }
  }
};

const discussionIn = (state: DiscussionState, id: string): Discussion =>
  state.discussions[id] ?? fail(`No discussion has id ${id}.`);

const packetIn = (discussion: Discussion, id: string): Comment => {
  const comment = discussion.comments.find((one) => one.id === id);
  return comment !== undefined && comment.suggestions.length > 0
    ? comment
    : fail(`Discussion ${discussion.id} has no packet with id ${id}.`);
};

/** Returns the decisions for the person's answer to one packet, as events. */
const answerEvents = (
  state: DiscussionState,
  ids: { readonly discussion: string; readonly comment: string },
  answerOf: (packet: Comment) => Answer,
  now: string,
): readonly NewEvent[] => {
  const discussion = discussionIn(state, ids.discussion);
  const packet = packetIn(discussion, ids.comment);
  const open = openParts(discussion, packet.id, now);
  if (open.length === 0) fail(`Every part of packet ${packet.id} has a decision.`);
  return decisionsFor(open, answerOf(packet)).map(({ suggestion, kind }) =>
    discussionDecidedEvent(authored, now, discussion.id, suggestion, kind),
  );
};

const droppedIds = (packet: Comment, drop: readonly number[]): readonly string[] =>
  drop.map(
    (number) =>
      packet.suggestions[number - 1]?.id ??
      fail(`Packet ${packet.id} has ${String(packet.suggestions.length)} parts, not ${String(number)}.`),
  );

const writeEvent = (projection: Projection, day: DayKey, text: string, now: string, newId: () => string): NewEvent => {
  const before = projection.document ?? fail('The planner has not been opened on any device yet.');
  const { document } = applyEdit(before, { kind: 'add-blocks', blocks: [{ day, text, type: 'text' }] }, newId);
  return changedEvent(authored, now, diff(before, document));
};

/** Returns the events a command writes for the person. Showing the queue records what it showed, as
 *  the review panel does. Throws with the reason when the command writes nothing. */
export const relayEvents = (
  projection: Projection,
  command: RelayCommand,
  now: string,
  newId: () => string,
): readonly NewEvent[] => {
  const state = projection.discussions;
  switch (command.kind) {
    case 'queue': {
      const ids = reviewQueue(state, now).map(({ id }) => id);
      return ids.length === 0 ? [] : [retrievalSurfacedEvent(authored, now, reviewRetrieval(newId(), ids))];
    }
    case 'take': {
      return answerEvents(state, command, (packet) => ({ kind: 'take', dropped: droppedIds(packet, command.drop) }), now);
    }
    case 'later': {
      return answerEvents(state, command, () => ({ kind: 'later' }), now);
    }
    case 'reply': {
      const discussion = discussionIn(state, command.discussion);
      const comment = { id: newId(), text: command.text, suggestions: [] };
      return [discussionCommentedEvent(authored, now, discussion.id, comment)];
    }
    case 'write': {
      return [writeEvent(projection, command.day, command.text, now, newId)];
    }
  }
};

const speakerOf = (actor: string): string => (actor.startsWith('author:') ? 'You' : actor);

/** Adds a part's decision to its line, or that it is open and ticked. */
const partState =
  (discussion: Discussion, open: ReadonlySet<string>) =>
  ({ suggestion }: Part): string => {
    if (open.has(suggestion.id)) return ' · open';
    return ` · ${latestDecision(discussion, suggestion.id)?.kind ?? 'open'}`;
  };

const commentLines = (
  projection: Projection,
  discussion: Discussion,
  now: string,
) => (comment: Comment): readonly string[] => {
  const state = projection.discussions;
  const said = `- ${speakerOf(comment.by)}, ${comment.at.slice(0, 10)}`;
  if (comment.suggestions.length === 0) return [`${said}: ${comment.text}`];
  const known = knownNames(state, goalNames(projection.document));
  const drawing = drawPacket(discussion.anchors, findSchema(state, discussion.schema), comment, known);
  const open = new Set(openParts(discussion, comment.id, now));
  return [
    `${said}, packet ${comment.id}: ${comment.text.trim() || 'no question'}`,
    ...renderPacket(drawing, partState(discussion, open)).map((line) => `  ${line}`),
  ];
};

/** Renders the review queue as the panel would show it: at most three discussions, oldest first,
 *  each packet drawn with the state of each part. */
export const renderQueue = (projection: Projection, now: string): string => {
  const queue = reviewQueue(projection.discussions, now);
  if (queue.length === 0) return 'Nothing is waiting on the person.';
  return queue
    .flatMap((discussion) => [
      '',
      `## Discussion ${discussion.id}`,
      ...discussion.comments.flatMap(commentLines(projection, discussion, now)),
    ])
    .join('\n')
    .trim();
};
