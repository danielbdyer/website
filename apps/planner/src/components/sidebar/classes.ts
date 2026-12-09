/**
 * Joins class names, leaving out false and undefined parts. It is built here rather than inside a
 * className attribute, so the formatter's class sorting never reorders a name with a dynamic part.
 */
export const classes = (...parts: (string | false | undefined)[]): string =>
  parts.filter(Boolean).join(' ');
