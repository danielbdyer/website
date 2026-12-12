// The planner refuses what an agent asks for by throwing an error whose message tells the agent what
// to change (check.ts, edits.ts). Pure.

/** Throws an error with a message for the agent. */
export const fail = (message: string): never => {
  throw new Error(message);
};
