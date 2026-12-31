// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.

/** A piece of a result's title, and whether it matches what was typed. */
export interface TitlePart {
  /** Where the piece starts in the title. */
  readonly at: number;
  readonly text: string;
  readonly lit: boolean;
}

type Range = readonly [start: number, end: number];

/** Returns where the query appears in a lowercased title: the whole query if it appears, otherwise
 *  each word of it that appears, earliest first. */
const rangesOf = (lower: string, query: string): readonly Range[] => {
  const at = lower.indexOf(query);
  if (at !== -1) return [[at, at + query.length]];
  return query
    .split(/\s+/)
    .flatMap((word): readonly Range[] => {
      const start = lower.indexOf(word);
      return start === -1 ? [] : [[start, start + word.length]];
    })
    .toSorted((a, b) => a[0] - b[0]);
};

interface Split {
  readonly parts: readonly TitlePart[];
  readonly cursor: number;
}

/** Adds the plain text before a range and the range itself, unless the range overlaps the one before. */
const addRange =
  (text: string) =>
  (split: Split, [start, end]: Range): Split => {
    if (start < split.cursor) return split;
    const before =
      start > split.cursor
        ? [{ at: split.cursor, text: text.slice(split.cursor, start), lit: false }]
        : [];
    const lit = { at: start, text: text.slice(start, end), lit: true };
    return { parts: [...split.parts, ...before, lit], cursor: end };
  };

/** Splits a result's title into the parts that match what was typed and the parts between them. */
export const titleParts = (text: string, query: string): readonly TitlePart[] => {
  const typed = query.trim().toLowerCase();
  if (!typed) return [{ at: 0, text, lit: false }];
  const { parts, cursor } = rangesOf(text.toLowerCase(), typed).reduce(addRange(text), {
    parts: [],
    cursor: 0,
  });
  return cursor < text.length
    ? [...parts, { at: cursor, text: text.slice(cursor), lit: false }]
    : parts;
};
