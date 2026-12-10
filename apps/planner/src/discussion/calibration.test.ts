// Tests for how packets crossed to the person (calibration.ts).

import { describe, expect, it } from 'vitest';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  seededEvent,
  type NewEvent,
} from '../log/events';
import { project } from '../log/project';
import { calibrationOf, renderCalibration } from './calibration';
import { discussionOpening, type SuggestionInput } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';
import type { DecisionKind } from './types';

const person = (confidence: number, quoted: boolean): SuggestionInput => ({
  block: 'b1',
  tag: 'person',
  values: { name: 'Mom' },
  ...(quoted ? { quotes: { name: 'Mom' } } : {}),
  confidence,
});

/** Opens a packet on b1 and decides its parts in order. */
const packet = (parts: readonly SuggestionInput[], kinds: readonly DecisionKind[]): NewEvent[] => {
  const opening = discussionOpening(
    planner(),
    EMPTY_DISCUSSIONS,
    { blocks: ['b1'], text: '', suggestions: parts },
    newId,
  );
  return [
    discussionOpenedEvent(AGENT, december(10), opening),
    ...kinds.flatMap((kind, index) => {
      const id = opening.comment.suggestions[index]?.id;
      return id === undefined
        ? []
        : [discussionDecidedEvent(PERSON, december(11), opening.discussion, id, kind)];
    }),
  ];
};

const stateOf = (events: readonly NewEvent[]) =>
  project(logOf([seededEvent(PERSON, december(8), planner()), ...events])).discussions;

describe('calibration', () => {
  it('tallies parts by band and by quoting, and packets by how they were taken', () => {
    const state = stateOf([
      ...packet([person(0.95, true), person(0.92, true)], ['accepted', 'accepted']),
      ...packet([person(0.75, true), person(0.6, false)], ['accepted', 'declined']),
      ...packet([person(0.3, false)], ['declined']),
      ...packet([person(0.8, false), person(0.5, true)], ['later']),
    ]);
    const calibration = calibrationOf(state);
    expect(calibration.packets).toEqual({ whole: 1, inPart: 1, declined: 1, waiting: 1 });
    expect(calibration.bands.map(({ from, to, tally }) => [from, to, tally])).toEqual([
      [0.9, 1, { accepted: 2, revised: 0, declined: 0, later: 0, waiting: 0 }],
      [0.7, 0.9, { accepted: 1, revised: 0, declined: 0, later: 1, waiting: 0 }],
      [0.5, 0.7, { accepted: 0, revised: 0, declined: 1, later: 0, waiting: 1 }],
      [0, 0.5, { accepted: 0, revised: 0, declined: 1, later: 0, waiting: 0 }],
    ]);
    expect(calibration.quoted).toEqual({
      accepted: 3,
      revised: 0,
      declined: 0,
      later: 0,
      waiting: 1,
    });
    expect(calibration.inferred).toEqual({
      accepted: 0,
      revised: 0,
      declined: 2,
      later: 1,
      waiting: 0,
    });
    expect(renderCalibration(calibration).split('\n')).toEqual([
      'Packets (an agent’s comments with suggestions, each with a confidence):',
      '- 4 packets: 1 taken whole, 1 taken in part, 1 declined whole, 1 waiting.',
      '- Parts by the agent’s confidence (accepted, revised, declined, later, waiting; the share accepted of those accepted, revised or declined):',
      '  90% to 100%: 2, 0, 0, 0, 0; 100% accepted',
      '  70% to under 90%: 1, 0, 0, 1, 0; 100% accepted',
      '  50% to under 70%: 0, 0, 1, 0, 1; 0% accepted',
      '  0% to under 50%: 0, 0, 1, 0, 0; 0% accepted',
      '- Parts with every value quoted: 3, 0, 0, 0, 1; 100% accepted.',
      '- Parts with an inferred value: 0, 0, 2, 1, 0; 0% accepted.',
    ]);
  });

  it('counts only an agent’s comments whose suggestions all carry a confidence', () => {
    const opening = discussionOpening(
      planner(),
      EMPTY_DISCUSSIONS,
      { blocks: ['b1'], text: 'Who is it?', suggestions: [] },
      newId,
    );
    const before = {
      id: 'c-old',
      text: 'Old.',
      suggestions: [{ id: 's-old', block: 'b1', tag: 'person', values: {} }],
    };
    const state = stateOf([
      discussionOpenedEvent(AGENT, december(10), opening),
      discussionCommentedEvent(AGENT, december(10, 10), opening.discussion, before),
    ]);
    expect(renderCalibration(calibrationOf(state))).toBe('Packets: none yet.');
  });
});
