// Tests for the phrasings the house avoids (prose.ts).

import { describe, expect, it } from 'vitest';
import { findProsePatterns } from './prose';

const examplesIn = (line: string): readonly string[] =>
  findProsePatterns(line).map((match) => match.example);

describe('findProsePatterns', () => {
  it('finds the phrasings Danny named in this branch’s own docs', () => {
    expect(examplesIn('Discussions beside the planner, and the agent that reads them')).toEqual(
      expect.arrayContaining(['a noun, and the noun that verbs it', 'kept beside the document']),
    );
    expect(
      examplesIn('Two schemas point at the same id, which is what makes them comparable.'),
    ).toEqual(['which is what makes it work']);
    expect(examplesIn('The latest decision on a suggestion is the one that counts.')).toEqual([
      'the one that counts',
    ]);
    expect(examplesIn('It is held to the same rules, and its instructions say so.')).toEqual(
      expect.arrayContaining(['and its instructions say so']),
    );
    expect(examplesIn('Danny’s word: it stays open, where an annotation is a label.')).toEqual([
      'where an annotation is a label',
    ]);
  });

  it('marks the phrasings plain writing rarely needs as refused', () => {
    const refusedTexts = (line: string) =>
      findProsePatterns(line)
        .filter((match) => match.refuse)
        .map((match) => match.text);
    expect(refusedTexts('Not a label, but a thread.')).toEqual(['Not a label, but']);
    expect(refusedTexts('Write it down — then rest.')).toEqual(['—']);
    expect(refusedTexts('The panel’s state, and the person’s actions in it.')).toEqual([]);
  });

  it('passes over the end of a list', () => {
    expect(
      examplesIn('This governs code, comments, error messages, and what agents write.'),
    ).toEqual([]);
    expect(
      examplesIn('The block ids, at most one short question, and the suggestions that fit.'),
    ).toEqual([]);
  });

  it('finds nothing in plain questions', () => {
    [
      'Have you started writing it?',
      'Want a thread for the recital?',
      'Is she playing in it, or coming to hear it?',
    ].forEach((line) => expect(examplesIn(line)).toEqual([]));
  });

  it('skips text in double quotes and backticks', () => {
    expect(examplesIn('No "a noun, and the noun that verbs it" constructions.')).toEqual([]);
    expect(examplesIn('Avoid `x — y` and “which is what” in comments.')).toEqual([]);
  });
});
