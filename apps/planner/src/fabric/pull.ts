// The decisions `to-fabric` makes before it writes anything (scripts/to-fabric.ts): where the log is
// read from, and whether a folder is one it created and may replace. Pure, so the script that reads and
// writes stays short.

/** Where a log is read from: the planner's server (its `GET /export`), or a file downloaded from it. */
export type LogSource =
  | { readonly kind: 'server'; readonly url: string; readonly origin: string }
  | { readonly kind: 'file'; readonly path: string };

/** Parses a source: a URL (`https://planner.example` or `…/export`) is the server; anything else is
 *  a file path. */
export const sourceOf = (given: string): LogSource => {
  if (!/^https?:\/\//i.test(given)) return { kind: 'file', path: given };
  const url = new URL(given);
  return { kind: 'server', url: new URL('/export', url).href, origin: url.origin };
};

/** The two folders a planner source holds (DECISIONS.md D-009). */
const PLANNER_FOLDERS = ['weeks', 'pages'] as const;

/** True when `to-fabric` may replace the folder: it does not exist yet, or holds only what it creates. */
export const isReplaceable = (entries: readonly string[]): boolean =>
  entries.every((entry) => (PLANNER_FOLDERS as readonly string[]).includes(entry));

/** Returns a one-line summary: how many weeks and pages were written, and when any last changed. */
export const summarizeWrite = (paths: readonly string[], touched: readonly string[]): string => {
  const count = (prefix: string) => paths.filter((path) => path.startsWith(prefix)).length;
  const last = touched.toSorted().at(-1);
  const weeks = count('weeks/');
  const pages = count('pages/');
  const counted = `${String(weeks)} ${weeks === 1 ? 'week' : 'weeks'} and ${String(pages)} ${pages === 1 ? 'page' : 'pages'}`;
  return last === undefined ? counted : `${counted}, last written ${last}`;
};
