// What Danny wrote, as markdown: the editor keeps a line as inline HTML (bold, italic, strike,
// code, links, colour), and the fabric reads markdown. Emphasis and links carry across; every
// other tag gives way to its text. Pure. Written here, so it meets the house's bar from birth.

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

/** A line of the editor's inline HTML, as markdown. */
export const markdownOf = (html: string): string => {
  const linked = html.replaceAll(LINK, (_, href: string, label: string) => `[${label}](${href})`);
  const marked = MARKS.reduce((text, [pattern, mark]) => text.replaceAll(pattern, mark), linked);
  return decodeEntities(marked.replaceAll(TAG, '')).trim();
};

/** A line as plain words, for a title or a summary: no marks, one line, at most `most` characters. */
export const plainOf = (html: string, most = 200): string => {
  const plain = markdownOf(html)
    .replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replaceAll(/[*~`]/g, '')
    .replaceAll(/\s+/g, ' ')
    .trim();
  return plain.length <= most ? plain : `${plain.slice(0, most - 1).trimEnd()}…`;
};
