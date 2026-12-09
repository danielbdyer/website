import { describe, expect, it } from 'vitest';
import { answer, pushesDirectly } from './push-guard.mjs';
import { isNetworkFailure, pushArgs } from './push.mjs';

describe('which failed pushes are tried again', () => {
  it('retries a remote it could not reach, or a connection that broke', () => {
    expect(
      isNetworkFailure(
        128,
        "fatal: unable to access 'https://github.com/x/y/': Could not resolve host: github.com",
      ),
    ).toBe(true);
    expect(
      isNetworkFailure(
        1,
        'error: RPC failed; curl 56 Recv failure: Connection reset by peer\nfatal: the remote end hung up unexpectedly',
      ),
    ).toBe(true);
  });

  it('never retries a refusal by the gates or the remote, however the gates’ output reads', () => {
    const gates =
      '> eslint .\n✖ 1 problem (0 errors, 1 warning)\nSummary: 0 error(s)\nhusky - pre-push script failed (code 1)\nerror: failed to push some refs';
    expect(isNetworkFailure(1, gates)).toBe(false);
    expect(
      isNetworkFailure(
        1,
        ' ! [rejected]        main -> main (fetch first)\nerror: failed to push some refs',
      ),
    ).toBe(false);
  });

  it('does not read a success, or a lint summary alone, as a failure', () => {
    expect(isNetworkFailure(0, 'Summary: 0 error(s)')).toBe(false);
    expect(isNetworkFailure(1, 'Summary: 0 error(s)')).toBe(false);
  });

  it('pushes the current branch to origin unless told otherwise', () => {
    expect(pushArgs([], 'claude/x')).toEqual(['-u', 'origin', 'claude/x']);
    expect(pushArgs(['--force-with-lease', 'origin', 'claude/x'], 'main')).toEqual([
      '--force-with-lease',
      'origin',
      'claude/x',
    ]);
  });
});

describe('the guard on git push', () => {
  it('turns back git push however it is written', () => {
    expect(pushesDirectly('git push -u origin main')).toBe(true);
    expect(pushesDirectly('cd /repo && git push')).toBe(true);
    expect(
      pushesDirectly(
        'for i in 1 2 3; do git push -q origin b 2>&1 | grep -E "error" && sleep 4 || break; done',
      ),
    ).toBe(true);
    expect(pushesDirectly('git -C /repo push origin b')).toBe(true);
    expect(pushesDirectly('(git push)')).toBe(true);
  });

  it('lets through what only mentions it, and pnpm push', () => {
    expect(pushesDirectly('pnpm push')).toBe(false);
    expect(pushesDirectly('git commit -m "the guard on git push"')).toBe(false);
    expect(
      pushesDirectly(
        "git commit -q -F - <<'EOF'\nfix: git push retried\n\ngit push no longer loops\nEOF",
      ),
    ).toBe(false);
    expect(pushesDirectly('git pushed')).toBe(false);
    expect(pushesDirectly('grep -rn "git push" docs')).toBe(false);
  });

  it('answers only for Bash, and only to deny', () => {
    expect(
      answer({ tool_name: 'Bash', tool_input: { command: 'git push' } })?.hookSpecificOutput
        .permissionDecision,
    ).toBe('deny');
    expect(answer({ tool_name: 'Bash', tool_input: { command: 'pnpm push' } })).toBeUndefined();
    expect(answer({ tool_name: 'Read', tool_input: { file_path: 'git push' } })).toBeUndefined();
    expect(answer(undefined)).toBeUndefined();
  });
});
