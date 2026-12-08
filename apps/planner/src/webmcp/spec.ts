// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.

/** What a tool is called with: the agent's arguments, as it sent them. */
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

/** A tool problem the agent can act on: the message says what to do instead. */
export function toolError(message: string): Error {
  const error = new Error(message);
  error.name = 'ToolError';
  return error;
}

/** Whether an error is a tool problem the agent can act on, rather than something that broke. */
export const isToolError = (error: unknown): error is Error =>
  error instanceof Error && error.name === 'ToolError';

/** An argument as text: a string as given, nothing as empty, anything else as JavaScript writes it. */
export function str(v: unknown): string {
  if (typeof v === 'string') return v;
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- an agent's argument can be anything JSON holds, and how JavaScript writes it as text is the reading wanted: a list as its items, anything else as itself
  return v == null ? '' : String(v);
}

/** A comma-separated list as its trimmed, non-empty parts. */
export const csv = (s: string): string[] =>
  s.split(',').flatMap((part) => {
    const t = part.trim();
    return t ? [t] : [];
  });

/** For filtering out the parts of a reply that had nothing to say. */
export const isSaid = (s: string | undefined): s is string => s !== undefined;

/** Lookups tried in turn: the first that finds anything decides, and the ones after it are not tried. */
export const firstHits = <T>(...tiers: (() => T[])[]): T[] =>
  tiers.reduce<T[]>((found, tier) => (found.length > 0 ? found : tier()), []);

/** Things grouped by a key: groups in the order their first member came, members in their own order. */
export const groupBy = <T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> =>
  xs.reduce((groups, x) => {
    const k = key(x);
    return groups.set(k, [...(groups.get(k) ?? []), x]);
  }, new Map<K, T[]>());

/** A step whose failure the agent can act on: what it throws comes back as a tool problem, `after` saying what to do. */
export function asToolError<T>(step: () => T, after = ''): T {
  try {
    return step();
  } catch (error) {
    throw toolError(`${(error as Error).message}${after}`);
  }
}
