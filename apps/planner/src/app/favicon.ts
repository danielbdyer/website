// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
/** The app icon's orange, also used for the tab icon. The in-app mark uses the theme's accent instead. */
const BRAND = '#f97316';

/** One diamond of the mark, as SVG markup. */
const diamond = (cx: number, cy: number, s: number, extra = '') =>
  `<rect x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" rx="${s * 0.12}" transform="rotate(45 ${cx} ${cy})"${extra}/>`;

/** Returns the tab icon as an SVG data URL: the orange mark on a dark tile, in every theme. */
export function favicon(): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">` +
    `<mask id="c"><rect width="40" height="40" fill="#fff"/><path d="M27.5 8.5Q28.6 12.9 33 14Q28.6 15.1 27.5 19.5Q26.4 15.1 22 14Q26.4 12.9 27.5 8.5Z" fill="#000"/></mask>` +
    `<rect width="40" height="40" rx="9" fill="#141311"/>` +
    `<g transform="translate(4.4 4.4) scale(0.78)" fill="${BRAND}">${diamond(6, 34, 5.5)}${diamond(15.5, 28, 8)}${diamond(27.5, 14, 15, ' mask="url(#c)"')}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
