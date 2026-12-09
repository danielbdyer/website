// `pnpm push [git push arguments]`: the one way this repository is pushed.
//
// With no arguments it pushes the current branch to origin and tracks it. It retries only a
// network failure (git could not reach the remote, or the connection broke), up to four times,
// waiting 2, 4, 8 and 16 seconds. A refusal, by the pre-push gates or by the remote, fails at once:
// the gates are never re-run for a push that cannot succeed. Whether a failure was the network is
// read from git's exit code and its own fatal messages, never from the gates' output, whose
// summaries ("0 error(s)") look like failures to a search for "error".
//
// Agents are held to this by a PreToolUse hook (scripts/push-guard.mjs, .claude/settings.json).

import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const DELAYS = [2, 4, 8, 16];

/** git's own words for a remote it could not reach or a connection that broke. */
const NETWORK = [
  /could not resolve host/i,
  /unable to access '/i,
  /connection (?:reset|refused|timed out)/i,
  /operation timed out/i,
  /failed to connect/i,
  /rpc failed/i,
  /the remote end hung up unexpectedly/i,
  /early eof/i,
  /ssl_read|tls connection|tls handshake/i,
  /http (?:502|503|504)/i,
];

/** git's words for a push the gates or the remote refused: never retried, whatever else was said. */
const REFUSED = [
  /failed to push some refs/i,
  /\[rejected\]/i,
  /\[remote rejected\]/i,
  /pre-push hook/i,
  /husky - /i,
];

/** Was this failed push the network's doing, and so worth another try? */
export const isNetworkFailure = (code, output) =>
  code !== 0 &&
  !REFUSED.some((pattern) => pattern.test(output)) &&
  NETWORK.some((pattern) => pattern.test(output));

/** The arguments for git push: the ones given, or the current branch to origin, tracked. */
export const pushArgs = (given, branch) => (given.length > 0 ? given : ['-u', 'origin', branch]);

const run = (command, args, { quiet = false } = {}) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['inherit', 'pipe', 'pipe'] });
    const chunks = [];
    const keep = (stream) => (chunk) => {
      chunks.push(String(chunk));
      if (!quiet) stream.write(chunk);
    };
    child.stdout.on('data', keep(process.stdout));
    child.stderr.on('data', keep(process.stderr));
    child.on('close', (code) => resolve({ code: code ?? 1, output: chunks.join('') }));
  });

const main = async () => {
  const branch = (await run('git', ['branch', '--show-current'], { quiet: true })).output.trim();
  const args = ['push', ...pushArgs(process.argv.slice(2), branch)];
  for (const [attempt, delay] of [...DELAYS, undefined].entries()) {
    const { code, output } = await run('git', args);
    if (code === 0) return 0;
    if (!isNetworkFailure(code, output) || delay === undefined) {
      console.error(
        `\npnpm push: git push failed (exit ${code})${isNetworkFailure(code, output) ? ' after every retry' : '; not a network failure, so not retried'}.`,
      );
      return code;
    }
    console.error(
      `\npnpm push: the network failed (attempt ${attempt + 1}); trying again in ${delay}s.`,
    );
    await new Promise((wake) => setTimeout(wake, delay * 1000));
  }
  return 1;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main();
