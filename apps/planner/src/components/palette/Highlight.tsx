// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { titleParts } from './titleParts';

/** A result's title, with the parts that match what was typed lit up. */
export function Highlight({ text, query }: { readonly text: string; readonly query: string }) {
  return titleParts(text, query).map((part) =>
    part.lit ? <mark key={part.at}>{part.text}</mark> : part.text,
  );
}
