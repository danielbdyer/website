// Attributes an agent's tool calls. A tool that changes the planner runs with its events attributed to
// the agent, with the agent's reason (INV-PLN-006; the fabric's INV-FAB-011 requires a `because` on every
// agent event). Each tool takes an optional `because`; when the agent leaves it out, the log records the
// tool's name and arguments.

import { storage } from './storage';
import type { ToolSpec } from './webmcp';

type Actor = `agent:${string}`;
type Args = Parameters<ToolSpec['execute']>[0];

const BECAUSE = {
  type: 'string',
  description:
    'Why you are making this change, in one sentence: what the person asked for, in their words if you have them. Stored with the change in their planner.',
};

interface ObjectSchema {
  readonly properties?: Readonly<Record<string, unknown>>;
}

const withBecause = (schema: object): object => ({
  ...schema,
  properties: { ...(schema as ObjectSchema).properties, because: BECAUSE },
});

/** The `because` recorded when the agent gave no reason: the tool's name and arguments. */
const missingReason = (name: string, args: Args): string => {
  const asked = JSON.stringify(args);
  return `called ${name}${asked === '{}' ? '' : ` with ${asked.slice(0, 200)}`}, without a reason`;
};

const reason = (name: string, because: unknown, rest: Args): string =>
  typeof because === 'string' && because.trim() !== '' ? because.trim() : missingReason(name, rest);

/** Wraps a tool so its events are attributed to `actor`, and adds a `because` parameter. */
export const attributeTool = (spec: ToolSpec, actor: Actor): ToolSpec =>
  spec.annotations?.readOnlyHint === true
    ? spec
    : {
        ...spec,
        inputSchema: withBecause(spec.inputSchema),
        execute: ({ because, ...rest }) =>
          storage.as({ actor, because: reason(spec.name, because, rest) }, () =>
            spec.execute(rest),
          ),
      };
