// A suggestion's tag and values as the person reads them.

import { describe, expect, it } from 'vitest';
import { asWords, readableValue, readableValues } from './readable';

describe('asWords', () => {
  it('writes a name as words, keeping a run of capitals', () => {
    expect(asWords('EncounterName')).toBe('Encounter name');
    expect(asWords('name')).toBe('Name');
    expect(asWords('AestheticForm')).toBe('Aesthetic form');
    expect(asWords('ConnectionsToWakingLife')).toBe('Connections to waking life');
    expect(asWords('ToDo')).toBe('To do');
    expect(asWords('URL')).toBe('URL');
    expect(asWords('PageURL')).toBe('Page URL');
    expect(asWords('relation')).toBe('Relation');
  });
});

describe('readableValue', () => {
  it('writes a date as its day, and leaves other values as they are', () => {
    expect(readableValue('2026-12-07')).toBe('Monday, December 7, 2026');
    expect(readableValue('Moved to tears')).toBe('Moved to tears');
    expect(readableValue(3)).toBe('3');
  });
});

describe('readableValues', () => {
  it('writes the tag and each value on one line', () => {
    expect(
      readableValues({
        id: 's1',
        block: 'b1',
        tag: 'Encounter',
        values: { Participants: 'Mom', Date: '2026-12-07', EmotionalTexture: 'Moved to tears' },
      }),
    ).toBe(
      'Encounter · Participants: Mom · Date: Monday, December 7, 2026 · Emotional texture: Moved to tears',
    );
  });

  it('writes a tag alone when it has no values', () => {
    expect(readableValues({ id: 's1', block: 'b1', tag: 'question', values: {} })).toBe('Question');
  });
});
