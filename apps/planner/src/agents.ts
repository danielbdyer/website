// An assistant's hand on the planner, named. A tool that changes the week runs with its changes
// written to the log as the agent's, with the agent's reason (INV-PLN-006; the fabric's
// INV-FAB-011 asks every agent event for a `because`). Each tool offers the agent a `because` to
// fill in; when it leaves it out, the log says which tool acted and with what. Written here, so it
// meets the house's bar from birth.

import { storage } from './storage';
import type { ToolSpec } from './webmcp';

type Actor = `agent:${string}`;
type Args = Parameters<ToolSpec['execute']>[0];

const BECAUSE = {
  type: 'string',
  description:
    'Why you are making this change, in a sentence: what the person asked for, in their words if you have them. Kept with the change in their planner.',
};

interface ObjectSchema {
  readonly properties?: Readonly<Record<string, unknown>>;
}

const withBecause = (schema: object): object => ({
  ...schema,
  properties: { ...(schema as ObjectSchema).properties, because: BECAUSE },
});

/** What the log says when the agent gave no reason: the tool, and what it was asked to do. */
const missingReason = (name: string, args: Args): string => {
  const asked = JSON.stringify(args);
  return `called ${name}${asked === '{}' ? '' : ` with ${asked.slice(0, 200)}`}, without a reason`;
};

const reason = (name: string, because: unknown, rest: Args): string =>
  typeof because === 'string' && because.trim() !== '' ? because.trim() : missingReason(name, rest);

/** `spec`, with what it changes written as `actor`'s, and a `because` for the agent to give. */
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
