// Writes a suggestion's tag and values as the person reads them in the review panel (EPIC.md Phase 4,
// "Suggestions read as sentences" and "One reading per comment"): a name such as EncounterName as
// "Encounter name", and a date as its day. The comment above holds the agent's reading; each
// suggestion row shows this line. Pure.

import type { FieldValue, Suggestion } from './types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const WORDS = /[A-Z]{2,}(?![a-z])|[A-Z]?[a-z0-9]+|[A-Z]/g;

/** Returns a tag's or field's name as words: "EncounterName" as "Encounter name", "name" as "Name".
 *  A run of capitals, such as "URL", is kept. */
export const asWords = (name: string): string => {
  const words = (name.match(WORDS) ?? [name]).map((word, index) =>
    index === 0 || /^[A-Z]{2,}$/.test(word) ? word : word.toLowerCase(),
  );
  const [first = '', ...rest] = words;
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest].join(' ');
};

/** Returns a value as the person reads it: a date as its day, such as "Monday, December 7, 2026",
 *  and links as their names, separated by semicolons. */
export const readableValue = (value: FieldValue): string => {
  if (typeof value === 'object') return value.map(({ name }) => name).join('; ');
  return typeof value === 'string' && DATE.test(value)
    ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : String(value);
};

/** Returns a suggestion's tag and values on one line, such as
 *  "Encounter · Participants: Mom · Date: Monday, December 7, 2026". A plain point is "Point" and
 *  its words. */
export const readableValues = (suggestion: Suggestion): string =>
  suggestion.tag === undefined
    ? ['Point', ...Object.values(suggestion.values).map(readableValue)].join(' · ')
    : [
        asWords(suggestion.tag),
        ...Object.entries(suggestion.values).map(
          ([field, value]) => `${asWords(field)}: ${readableValue(value)}`,
        ),
      ].join(' · ');
