// What the relay writes for the person and how it shows the review (EPIC.md Phase 4, "Reviewing from a
// session" and "Answering many at once"). The relay is a device of the person's that a session runs.
// It writes only what the person answered in the session: an answer sheet of packets taken, put off
// or revised and replies, or text they dictated. Each event is theirs. The log names `relay` as the
// device it came from. Discussions, packets and parts are named by number, such as 7.2.5. Pure;
// scripts/relay.ts sends the events.

import { parseDocument } from '../agent/blocks';
import { decisionsFor, openParts, type Answer } from '../discussion/answer';
import { fail } from '../discussion/check';
import {
  findDiscussion,
  findSchema,
  latestDecision,
  packetsOf,
  withDiscussionEvents,
} from '../discussion/fold';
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
import { countPlaced, placeTrees } from '../outline/place';
import { outlineTrees } from '../outline/trees';
import { takeInText } from '../source/source';

/** The device id the relay connects as. */
export const RELAY_DEVICE = 'relay';

/** One line of an answer sheet, with the line as the person's session wrote it. */
export type SheetLine = { readonly text: string } & (
  | {
      readonly kind: 'take';
      readonly discussion: number;
      readonly packet: number;
      readonly drop: readonly number[];
    }
  | { readonly kind: 'later'; readonly discussion: number; readonly packet: number }
  | {
      readonly kind: 'revise';
      readonly discussion: number;
      readonly packet: number;
      readonly part: number;
      readonly words: string;
    }
  | { readonly kind: 'say'; readonly discussion: number; readonly words: string }
);

export type RelayCommand =
  | { readonly kind: 'queue' }
  | { readonly kind: 'trees' }
  | { readonly kind: 'place' }
  | { readonly kind: 'answer'; readonly sheet: readonly SheetLine[] }
  | {
      readonly kind: 'write';
      readonly day: DayKey;
      readonly name: string;
      readonly paragraphs: readonly string[];
    };

/** What one command or sheet line writes, with what it was. */
export interface Writing {
  readonly said: string;
  readonly events: readonly NewEvent[];
}

const USAGE = [
  'queue',
  'trees',
  'place, to write the trees the person has into the planner as pages',
  'answer [one line of the sheet; without it, the sheet is read from the input]',
  'write <day or today> <text, or - to read it from the input>, taken in as a source',
].join('\n  ');

const SHEET_USAGE = [
  '<discussion>.<packet> all',
  '<discussion>.<packet> all but <part numbers>',
  '<discussion>.<packet> later',
  '<discussion>.<packet>.<part> revise <the person’s words>',
  '<discussion> say <the person’s words>',
].join('\n  ');

const isDayKey = (word: string): word is DayKey => (DAY_KEYS as readonly string[]).includes(word);

const dayOf = (word: string | undefined, today: DayKey): DayKey => {
  if (word === 'today') return today;
  return word !== undefined && isDayKey(word)
    ? word
    : fail(`"${word ?? ''}" is not a day. Use today or one of: ${DAY_KEYS.join(', ')}.`);
};

/** Splits a text into paragraphs at blank lines, each on one line. */
export const paragraphsOf = (text: string): readonly string[] =>
  text.split(/\n\s*\n/u).flatMap((paragraph) => {
    const line = paragraph.replaceAll(/\s*\n\s*/gu, ' ').trim();
    return line === '' ? [] : [line];
  });

const NAME_WORDS = 8;

/** The first words of a paragraph, to name a text that has no heading. */
const firstWords = (paragraph: string): string => {
  const words = paragraph.split(/\s+/u).filter((word) => word !== '');
  return words.length > NAME_WORDS ? `${words.slice(0, NAME_WORDS).join(' ')}…` : words.join(' ');
};

/** Reads a text to take in as a source: its name and its paragraphs. A first line that starts with
 *  "# " names it; otherwise its first words do. */
export const textSource = (
  text: string,
): { readonly name: string; readonly paragraphs: readonly string[] } => {
  const [first = '', ...rest] = text.trimStart().split('\n');
  const heading = /^#\s+(.+)$/u.exec(first.trim())?.[1]?.trim();
  const paragraphs = paragraphsOf(heading === undefined ? text : rest.join('\n'));
  return { name: heading ?? firstWords(paragraphs[0] ?? ''), paragraphs };
};

const sheetError = (text: string): never =>
  fail(`Can't read "${text}". Each line of a sheet is one of:\n  ${SHEET_USAGE}`);

const partNumber =
  (text: string) =>
  (word: string): number =>
    /^[1-8]$/u.test(word) ? Number(word) : sheetError(text);

/** Reads one line of an answer sheet. */
const parseLine = (text: string): SheetLine => {
  const [reference = '', verb, ...rest] = text.trim().split(/\s+/u);
  const [discussion, packet, part] = reference.split('.').map(Number);
  const words = rest.join(' ');
  if (discussion === undefined || !/^\d+(\.\d+){0,2}$/u.test(reference)) return sheetError(text);
  if (packet === undefined)
    return verb === 'say' && words !== ''
      ? { text, kind: 'say', discussion, words }
      : sheetError(text);
  if (part !== undefined)
    return verb === 'revise' && words !== ''
      ? { text, kind: 'revise', discussion, packet, part, words }
      : sheetError(text);
  if (verb === 'later' && rest.length === 0) return { text, kind: 'later', discussion, packet };
  if (verb !== 'all') return sheetError(text);
  if (rest.length === 0) return { text, kind: 'take', discussion, packet, drop: [] };
  const [but, ...numbers] = rest;
  return but === 'but' && numbers.length > 0
    ? { text, kind: 'take', discussion, packet, drop: numbers.map(partNumber(text)) }
    : sheetError(text);
};

/** Reads an answer sheet: one answer a line. Blank lines and lines starting with # are skipped. */
export const parseSheet = (sheet: string): readonly SheetLine[] =>
  sheet
    .split('\n')
    .flatMap((line) =>
      line.trim() === '' || line.trim().startsWith('#') ? [] : [parseLine(line)],
    );

/** Reads a command from the words after the server's address. `today` is the day key a write to
 *  today goes to, and `input` is what the session sent on the input, for a sheet or a text. */
export const parseCommand = (words: readonly string[], today: DayKey, input = ''): RelayCommand => {
  const [kind, ...rest] = words;
  switch (kind) {
    case 'queue':
    case 'trees':
    case 'place': {
      return { kind };
    }
    case 'answer': {
      const sheet = parseSheet(rest.length === 0 ? input : rest.join(' '));
      return sheet.length === 0 ? fail('The answer sheet is empty.') : { kind, sheet };
    }
    case 'write': {
      const [day, ...text] = rest;
      const { name, paragraphs } = textSource(text.join(' ') === '-' ? input : text.join(' '));
      return paragraphs.length === 0
        ? fail('Give the text to write.')
        : { kind, day: dayOf(day, today), name, paragraphs };
    }
    default: {
      return fail(`Commands:\n  ${USAGE}`);
    }
  }
};

const discussionIn = (state: DiscussionState, number: number): Discussion =>
  findDiscussion(state, String(number)) ?? fail(`No discussion has number ${String(number)}.`);

const packetIn = (discussion: Discussion, number: number): Comment =>
  packetsOf(discussion)[number - 1] ??
  fail(
    `Discussion ${String(discussion.number)} has ${String(packetsOf(discussion).length)} packets, not ${String(number)}.`,
  );

const partIn = (discussion: Discussion, packet: Comment, number: number): string =>
  packet.suggestions[number - 1]?.id ??
  fail(
    `Packet ${String(discussion.number)}.${String(packetsOf(discussion).indexOf(packet) + 1)} has ${String(packet.suggestions.length)} parts, not ${String(number)}.`,
  );

/** Returns a decision for each of a packet's open parts. A packet with none open writes nothing. */
const answerEvents = (
  discussion: Discussion,
  packet: Comment,
  answer: Answer,
  now: string,
): readonly NewEvent[] =>
  decisionsFor(openParts(discussion, packet.id, now), answer).map(({ suggestion, kind }) =>
    discussionDecidedEvent(authored, now, discussion.id, suggestion, kind),
  );

const lineEvents = (
  state: DiscussionState,
  line: SheetLine,
  now: string,
  newId: () => string,
): readonly NewEvent[] => {
  const discussion = discussionIn(state, line.discussion);
  if (line.kind === 'say') {
    const comment = { id: newId(), text: line.words, suggestions: [] };
    return [discussionCommentedEvent(authored, now, discussion.id, comment)];
  }
  const packet = packetIn(discussion, line.packet);
  switch (line.kind) {
    case 'take': {
      const dropped = line.drop.map((number) => partIn(discussion, packet, number));
      return answerEvents(discussion, packet, { kind: 'take', dropped }, now);
    }
    case 'later': {
      return answerEvents(discussion, packet, { kind: 'later' }, now);
    }
    case 'revise': {
      const suggestion = partIn(discussion, packet, line.part);
      return [
        discussionDecidedEvent(authored, now, discussion.id, suggestion, 'revised', line.words),
      ];
    }
  }
};

/** Returns what each line of a sheet writes. Revisions are written first, so taking a packet leaves
 *  its revised parts as revised. Each line is read against the discussions as the lines before it
 *  left them. */
const sheetWrites = (
  state: DiscussionState,
  sheet: readonly SheetLine[],
  now: string,
  newId: () => string,
): readonly Writing[] =>
  [
    ...sheet.filter(({ kind }) => kind === 'revise'),
    ...sheet.filter(({ kind }) => kind !== 'revise'),
  ].reduce<{ readonly state: DiscussionState; readonly written: readonly Writing[] }>(
    (done, line) => {
      const events = lineEvents(done.state, line, now, newId);
      return {
        state: withDiscussionEvents(done.state, events),
        written: [...done.written, { said: line.text, events }],
      };
    },
    { state, written: [] },
  ).written;

type Write = Extract<RelayCommand, { kind: 'write' }>;

/** Takes in what the person wrote as a source of theirs, with a line in the day that opens it. */
const sourceEvent = (
  projection: Projection,
  write: Write,
  now: string,
  newId: () => string,
): NewEvent => {
  const before = projection.document ?? fail('The planner has not been opened on any device yet.');
  const { day, name, paragraphs } = write;
  const text = { day, name, paragraphs, from: authored.actor, received: now };
  const document = takeInText(parseDocument(before), text, newId);
  return changedEvent(authored, now, diff(before, document));
};

const countOf = (count: number, word: string): string =>
  `${String(count)} ${word}${count === 1 ? '' : 's'}`;

/** Places the trees the person has into the planner, adding what isn't placed yet. */
const placeWriting = (projection: Projection, now: string, newId: () => string): Writing => {
  const before = projection.document ?? fail('The planner has not been opened on any device yet.');
  const doc = parseDocument(before);
  const trees = outlineTrees(projection.discussions, doc);
  const placed = placeTrees(doc, trees, newId);
  const [had, has] = [countPlaced(doc), countPlaced(placed)];
  const points = has.points - had.points;
  const references = has.references - had.references;
  if (points === 0 && references === 0)
    return { said: `place: nothing new in ${countOf(trees.length, 'tree')}`, events: [] };
  const said = `place ${countOf(trees.length, 'tree')}: ${countOf(points, 'new point')}, ${countOf(references, 'new reference')}`;
  return { said, events: [changedEvent(authored, now, diff(before, placed))] };
};

/** Returns what a command writes for the person. Showing the queue records what it showed, as the
 *  review panel does. Throws with the reason when a command or a line can't be written. */
export const relayWrites = (
  projection: Projection,
  command: RelayCommand,
  now: string,
  newId: () => string,
): readonly Writing[] => {
  const state = projection.discussions;
  switch (command.kind) {
    case 'queue': {
      const ids = reviewQueue(state, now).map(({ id }) => id);
      const events =
        ids.length === 0
          ? []
          : [retrievalSurfacedEvent(authored, now, reviewRetrieval(newId(), ids))];
      return [{ said: 'queue', events }];
    }
    case 'trees': {
      return [];
    }
    case 'place': {
      return [placeWriting(projection, now, newId)];
    }
    case 'answer': {
      return sheetWrites(state, command.sheet, now, newId);
    }
    case 'write': {
      const count = command.paragraphs.length;
      const parts = `${String(count)} ${count === 1 ? 'paragraph' : 'paragraphs'}`;
      const said = `take in "${command.name}", ${parts}, as a source on ${command.day}`;
      return [{ said, events: [sourceEvent(projection, command, now, newId)] }];
    }
  }
};

/** Says in a few words what events write, such as "5 accepted, 1 declined". */
export const describeEvents = (events: readonly NewEvent[]): string => {
  const kinds = events.flatMap((event) => {
    if (event.kind === 'discussion.decided') return [event.payload.decision];
    return [event.kind === 'discussion.commented' ? 'reply' : event.kind];
  });
  const counts = [...new Set(kinds)].map(
    (kind) => `${String(kinds.filter((one) => one === kind).length)} ${kind}`,
  );
  return counts.length === 0 ? 'nothing open, nothing written' : counts.join(', ');
};

const speakerOf = (actor: string): string => (actor.startsWith('author:') ? 'You' : actor);

/** Adds a part's decision to its line, or that it is open and ticked. */
const partState =
  (discussion: Discussion, open: ReadonlySet<string>) =>
  ({ suggestion }: Part): string => {
    if (open.has(suggestion.id)) return ' · open';
    const decision = latestDecision(discussion, suggestion.id);
    const words = decision?.words === undefined ? '' : `: "${decision.words}"`;
    return ` · ${decision?.kind ?? 'open'}${words}`;
  };

const commentLines =
  (projection: Projection, discussion: Discussion, now: string) =>
  (comment: Comment): readonly string[] => {
    const state = projection.discussions;
    const said = `- ${speakerOf(comment.by)}, ${comment.at.slice(0, 10)}`;
    if (comment.suggestions.length === 0) return [`${said}: ${comment.text}`];
    const known = knownNames(state, goalNames(projection.document));
    const drawing = drawPacket(
      discussion.anchors,
      findSchema(state, discussion.schema),
      comment,
      known,
    );
    const open = new Set(openParts(discussion, comment.id, now));
    const number = `${String(discussion.number)}.${String(packetsOf(discussion).indexOf(comment) + 1)}`;
    return [
      `${said}, packet ${number}: ${comment.text.trim() || 'no question'}`,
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
      `## Discussion ${String(discussion.number)}`,
      ...discussion.comments.flatMap(commentLines(projection, discussion, now)),
    ])
    .join('\n')
    .trim();
};
