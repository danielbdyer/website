// A Claude Code PreToolUse hook (.claude/settings.json): a Bash command that runs `git push` itself
// is turned back, with the reason, toward `pnpm push` (scripts/push.mjs), which retries network
// failures only and never re-runs the gates after a real refusal. Words inside quotes or a heredoc,
// such as a commit message mentioning git push, are not commands and are let through.

import { pathToFileURL } from 'node:url';

const HEREDOC = /<<-?\s*(['"]?)(\w+)\1[\s\S]*?\n\s*\2(?=\s|$)/g;
const QUOTED = /'[^']*'|"(?:\\.|[^"\\])*"/g;
const GIT_PUSH = /(?:^|[\s;&|(`{])git(?:\s+-[cC]\s+\S+)*\s+push(?=\s|$|[;&|)])/;

/** Does this shell command run `git push` itself, rather than mention it? */
export const pushesDirectly = (command) =>
  GIT_PUSH.test(command.replace(HEREDOC, '').replace(QUOTED, "''"));

export const REASON =
  'Push with `pnpm push` (scripts/push.mjs), not `git push`: it pushes the current branch, retries network failures only, and never re-runs the pre-push gates after a real refusal. Arguments pass through: `pnpm push --force-with-lease origin <branch>`.';

/** The hook's answer for one tool call, or nothing to let it run. */
export const answer = (call) =>
  call?.tool_name === 'Bash' &&
  typeof call.tool_input?.command === 'string' &&
  pushesDirectly(call.tool_input.command)
    ? {
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: REASON,
        },
      }
    : undefined;

const read = async () => {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(String(chunk));
  try {
    return JSON.parse(chunks.join(''));
  } catch {
    return undefined;
  }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const said = answer(await read());
  if (said !== undefined) process.stdout.write(JSON.stringify(said));
}
