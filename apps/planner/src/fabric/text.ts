// Converts the planner's text to markdown: the editor stores a line as inline HTML (bold, italic,
// strike, code, links, colour), and the fabric reads markdown. Emphasis and links are converted; every
// other tag is replaced by its text. Pure.

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
};

const decodeEntities = (text: string): string =>
  text
    .replaceAll(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replaceAll(/&([a-z]+|#39);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);

const MARKS: readonly (readonly [RegExp, string])[] = [
  [/<\s*br\s*\/?>/gi, '\n'],
  [/<\/?(?:b|strong)\b[^>]*>/gi, '**'],
  [/<\/?(?:i|em)\b[^>]*>/gi, '*'],
  [/<\/?(?:s|strike|del)\b[^>]*>/gi, '~~'],
  [/<\/?code\b[^>]*>/gi, '`'],
];

const LINK = /<a\b[^>]*\bhref\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
const TAG = /<[^>]+>/g;

/** Converts a line of the editor's inline HTML to markdown. */
export const markdownOf = (html: string): string => {
  const linked = html.replaceAll(LINK, (_, href: string, label: string) => `[${label}](${href})`);
  const marked = MARKS.reduce((text, [pattern, mark]) => text.replaceAll(pattern, mark), linked);
  return decodeEntities(marked.replaceAll(TAG, '')).trim();
};

/** Converts a line to plain text for a title or summary: no marks, one line, at most `most` characters. */
export const plainOf = (html: string, most = 200): string => {
  const plain = markdownOf(html)
    .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replaceAll(/[*~`]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  return plain.length <= most ? plain : `${plain.slice(0, most - 1).trimEnd()}…`;
};
