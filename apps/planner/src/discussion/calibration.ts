// How packets crossed to the person, read from the discussions (EPIC.md Phase 4, "Packets"; earned
// autonomy, step 2). For each band of an agent's confidence, how many parts the person accepted,
// revised, declined or put off; the same for parts with every value quoted and parts with an inferred value;
// and how many packets they took whole, in part, or not at all. Only packets count: an agent's comment
// whose suggestions all carry a confidence. read_retrievals renders it. Pure.

import { latestDecision } from './fold';
import type { Discussion, DiscussionState, Suggestion } from './types';

/** The lower edge of each band of confidence, highest first. */
export const CONFIDENCE_BANDS = [0.9, 0.7, 0.5, 0] as const;

export interface Tally {
  readonly accepted: number;
  readonly revised: number;
  readonly declined: number;
  readonly later: number;
  /** Parts with no decision yet. */
  readonly waiting: number;
}

export interface Band {
  /** The band holds confidences from `from`, up to the next band's edge. */
  readonly from: number;
  readonly to: number;
  readonly tally: Tally;
}

export interface Calibration {
  readonly bands: readonly Band[];
  readonly quoted: Tally;
  readonly inferred: Tally;
  readonly packets: {
    readonly whole: number;
    readonly inPart: number;
    readonly declined: number;
    readonly waiting: number;
  };
}

type Outcome = keyof Tally;

interface PartOutcome {
  readonly suggestion: Suggestion;
  readonly confidence: number;
  readonly outcome: Outcome;
}

const EMPTY_TALLY: Tally = { accepted: 0, revised: 0, declined: 0, later: 0, waiting: 0 };

const tallyOf = (parts: readonly PartOutcome[]): Tally =>
  parts.reduce((tally, { outcome }) => ({ ...tally, [outcome]: tally[outcome] + 1 }), EMPTY_TALLY);

const isQuoted = ({ values, quotes }: Suggestion): boolean =>
  Object.keys(values).every((field) => quotes?.[field] !== undefined);

/** Each packet in a discussion, as the outcomes of its parts. */
const packetsIn = (discussion: Discussion): readonly (readonly PartOutcome[])[] =>
  discussion.comments.flatMap((comment) => {
    const parts = comment.suggestions.flatMap((suggestion): readonly PartOutcome[] => {
      const { confidence } = suggestion;
      const outcome = latestDecision(discussion, suggestion.id)?.kind ?? 'waiting';
      return confidence === undefined ? [] : [{ suggestion, confidence, outcome }];
    });
    const isPacket =
      comment.by.startsWith('agent:') &&
      parts.length > 0 &&
      parts.length === comment.suggestions.length;
    return isPacket ? [parts] : [];
  });

const packetOutcome = (parts: readonly PartOutcome[]): keyof Calibration['packets'] => {
  if (parts.some(({ outcome }) => outcome === 'waiting' || outcome === 'later')) return 'waiting';
  const accepted = parts.filter(({ outcome }) => outcome === 'accepted').length;
  if (accepted === parts.length) return 'whole';
  return accepted === 0 ? 'declined' : 'inPart';
};

const bandOf = (confidence: number): number =>
  CONFIDENCE_BANDS.find((from) => confidence >= from) ?? 0;

/** Reads how packets crossed to the person from every discussion. */
export const calibrationOf = (state: DiscussionState): Calibration => {
  const packets = Object.values(state.discussions).flatMap(packetsIn);
  const parts = packets.flat();
  return {
    bands: CONFIDENCE_BANDS.map((from, index) => ({
      from,
      to: CONFIDENCE_BANDS[index - 1] ?? 1,
      tally: tallyOf(parts.filter(({ confidence }) => bandOf(confidence) === from)),
    })),
    quoted: tallyOf(parts.filter(({ suggestion }) => isQuoted(suggestion))),
    inferred: tallyOf(parts.filter(({ suggestion }) => !isQuoted(suggestion))),
    packets: packets.reduce(
      (counts, packet) => {
        const outcome = packetOutcome(packet);
        return { ...counts, [outcome]: counts[outcome] + 1 };
      },
      { whole: 0, inPart: 0, declined: 0, waiting: 0 },
    ),
  };
};

const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** A tally as "accepted, revised, declined, later, waiting", with the share accepted of those
 *  decided. */
const renderTally = ({ accepted, revised, declined, later, waiting }: Tally): string => {
  const decided = accepted + revised + declined;
  const share = decided === 0 ? 'none decided yet' : `${percent(accepted / decided)} accepted`;
  return `${accepted}, ${revised}, ${declined}, ${later}, ${waiting}; ${share}`;
};

const bandName = ({ from, to }: Band): string =>
  to === 1 ? `${percent(from)} to 100%` : `${percent(from)} to under ${percent(to)}`;

/** Renders the calibration for an agent to read. */
export const renderCalibration = (calibration: Calibration): string => {
  const { whole, inPart, declined, waiting } = calibration.packets;
  const count = whole + inPart + declined + waiting;
  if (count === 0) return 'Packets: none yet.';
  return [
    'Packets (an agent’s comments with suggestions, each with a confidence):',
    `- ${count} ${count === 1 ? 'packet' : 'packets'}: ${whole} taken whole, ${inPart} taken in part, ${declined} declined whole, ${waiting} waiting.`,
    '- Parts by the agent’s confidence (accepted, revised, declined, later, waiting; the share accepted of those accepted, revised or declined):',
    ...calibration.bands.map((band) => `  ${bandName(band)}: ${renderTally(band.tally)}`),
    `- Parts with every value quoted: ${renderTally(calibration.quoted)}.`,
    `- Parts with an inferred value: ${renderTally(calibration.inferred)}.`,
  ].join('\n');
};
