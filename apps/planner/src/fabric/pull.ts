// What `to-fabric` decides before it touches anything (scripts/to-fabric.ts): where the log is read
// from, and whether a folder is one it made and may make again. Pure, so the script that does the
// reading and writing stays a few lines. Written here, so it meets the house's bar from birth.

/** Where a log is read from: the planner's server (its `GET /export`), or a file downloaded from it. */
export type LogSource =
  | { readonly kind: 'server'; readonly url: string; readonly origin: string }
  | { readonly kind: 'file'; readonly path: string };

/** `https://planner.example` or `…/export` reads the server; anything else is a file's path. */
export const sourceOf = (given: string): LogSource => {
  if (!/^https?:\/\//i.test(given)) return { kind: 'file', path: given };
  const url = new URL(given);
  return { kind: 'server', url: new URL('/export', url).href, origin: url.origin };
};

/** The two folders a planner source holds (DECISIONS.md D-009). */
const PLANNER_FOLDERS = ['weeks', 'pages'] as const;

/** A folder `to-fabric` may replace: one that is not there yet, or holds only what it makes. */
export const isReplaceable = (entries: readonly string[]): boolean =>
  entries.every((entry) => (PLANNER_FOLDERS as readonly string[]).includes(entry));

/** One line for the person: how much was written, and the last time anything in it changed. */
export const summarizeWrite = (paths: readonly string[], touched: readonly string[]): string => {
  const count = (prefix: string) => paths.filter((path) => path.startsWith(prefix)).length;
  const last = touched.toSorted().at(-1);
  const weeks = count('weeks/');
  const pages = count('pages/');
  const counted = `${String(weeks)} ${weeks === 1 ? 'week' : 'weeks'} and ${String(pages)} ${pages === 1 ? 'page' : 'pages'}`;
  return last === undefined ? counted : `${counted}, last written ${last}`;
};
