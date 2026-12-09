// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.

/** The arguments the agent sent to a tool. */
export type Args = Record<string, unknown>;

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: {
    readOnlyHint?: boolean;
    untrustedContentHint?: boolean;
    consequentialHint?: boolean;
  };
  /** Returns a short, agent-readable summary; throws a tool error with what to do instead. */
  execute: (args: Args) => string | Promise<string>;
}

/** Creates an error the agent can act on; the message says what to do instead. */
export function toolError(message: string): Error {
  const error = new Error(message);
  error.name = 'ToolError';
  return error;
}

/** Whether an error is a tool problem the agent can act on, rather than something that broke. */
export const isToolError = (error: unknown): error is Error =>
  error instanceof Error && error.name === 'ToolError';

/** Converts an argument to text: a string as is, null or undefined as empty, anything else with String(). */
export function str(v: unknown): string {
  if (typeof v === 'string') return v;
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- an agent's argument can be any JSON value, and String() gives the text wanted: a list as its items, anything else as itself
  return v == null ? '' : String(v);
}

/** Splits a comma-separated list into its trimmed, non-empty parts. */
export const csv = (s: string): string[] =>
  s.split(',').flatMap((part) => {
    const t = part.trim();
    return t ? [t] : [];
  });

/** Type guard for filtering out the undefined parts of a reply. */
export const isDefined = (s: string | undefined): s is string => s !== undefined;

/** Runs lookups in order and returns the first non-empty result; later lookups are not run. */
export const firstHits = <T>(...tiers: (() => T[])[]): T[] =>
  tiers.reduce<T[]>((found, tier) => (found.length > 0 ? found : tier()), []);

/** Groups items by a key. Groups are in order of their first member; members keep their order. */
export const groupBy = <T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> =>
  xs.reduce((groups, x) => {
    const k = key(x);
    return groups.set(k, [...(groups.get(k) ?? []), x]);
  }, new Map<K, T[]>());

/** Runs `step` and rethrows any error as a tool error, with `after` appended to say what to do. */
export function asToolError<T>(step: () => T, after = ''): T {
  try {
    return step();
  } catch (error) {
    throw toolError(`${(error as Error).message}${after}`);
  }
}
