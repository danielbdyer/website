import { describe, expect, it } from 'vitest';
import { titleParts } from './titleParts';

const lit = (text: string, query: string) =>
  titleParts(text, query)
    .filter((part) => part.lit)
    .map((part) => part.text);

describe('titleParts', () => {
  it('lights the whole query where it appears, ignoring case', () => {
    expect(lit('Practice the Bach suite', 'bach SUITE')).toEqual(['Bach suite']);
  });

  it('lights each word that appears when the whole query does not, earliest first', () => {
    expect(lit('Call the cellist about Bach', 'bach cellist')).toEqual(['cellist', 'Bach']);
  });

  it('skips a word that overlaps one already lit', () => {
    expect(lit('cello', 'cell ello')).toEqual(['cell']);
  });

  it('keeps every character of the title, in order', () => {
    const parts = titleParts('Call the cellist about Bach', 'bach cellist');
    expect(parts.map((part) => part.text).join('')).toBe('Call the cellist about Bach');
    expect(parts.map((part) => part.at)).toEqual([0, 9, 16, 23]);
  });

  it('lights nothing for an empty query or one that does not appear', () => {
    expect(titleParts('Cello', '  ')).toEqual([{ at: 0, text: 'Cello', lit: false }]);
    expect(lit('Cello', 'viola')).toEqual([]);
  });
});
