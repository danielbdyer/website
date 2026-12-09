/**
 * A class list from its parts, leaving out the ones that are off. Built here rather than inside a
 * className attribute, so the formatter's class sorting never reorders a name with a dynamic part.
 */
export const classes = (...parts: (string | false | undefined)[]): string =>
  parts.filter(Boolean).join(' ');
