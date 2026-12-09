// The harvest script, run against a made-up upstream: take, change here, then pull her later work.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'harvest.mjs');
const NOTICE = '// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.\n';
const lines = (...xs) => xs.map((x) => `${x}\n`).join('');

// Inside a git hook, git sets GIT_DIR and its kin for the repository being pushed. Inherited, they would
// point this test's made-up repositories at the real one, so every child here runs without them.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
    cwd,
    env,
  })
    .toString()
    .trim();

/** Runs the script in a planner root, returning its output whether it passed or not. */
const run = (root, ...args) => {
  try {
    return {
      code: 0,
      out: execFileSync('node', [join(root, 'scripts/harvest.mjs'), ...args], {
        env,
        stdio: 'pipe',
      }).toString(),
    };
  } catch (error) {
    return { code: error.status, out: `${error.stdout}${error.stderr}` };
  }
};

const commitAll = (repo, files, message) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  }
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', message);
  return git(repo, 'rev-parse', 'HEAD');
};

describe('harvest pull', () => {
  const at = {};

  beforeAll(() => {
    const base = mkdtempSync(join(tmpdir(), 'harvest-test-'));
    at.upstream = join(base, 'upstream');
    at.root = join(base, 'planner');
    mkdirSync(at.upstream);
    mkdirSync(join(at.root, 'scripts'), { recursive: true });
    copyFileSync(SCRIPT, join(at.root, 'scripts/harvest.mjs'));
    git(at.upstream, 'init', '-q');

    at.first = commitAll(
      at.upstream,
      {
        'src/untouched.ts': lines('one', 'two'),
        'src/both.ts': lines('alpha', 'beta', 'gamma', 'delta', 'epsilon'),
        'src/clash.ts': lines('the same line'),
        'src/gone.ts': lines('soon gone'),
      },
      'first',
    );
    run(
      at.root,
      'take',
      at.upstream,
      at.first,
      'src/untouched.ts',
      'src/both.ts',
      'src/clash.ts',
      'src/gone.ts',
    );

    // Changed here: a notice and a first line on one file, a rewritten line on another.
    writeFileSync(
      join(at.root, 'src/both.ts'),
      NOTICE + lines('ALPHA', 'beta', 'gamma', 'delta', 'epsilon'),
    );
    writeFileSync(join(at.root, 'src/clash.ts'), NOTICE + lines('our line'));

    git(at.upstream, 'rm', '-q', 'src/gone.ts');
    at.second = commitAll(
      at.upstream,
      {
        'src/untouched.ts': lines('one', 'two', 'three'),
        'src/both.ts': lines('alpha', 'beta', 'gamma', 'delta', 'EPSILON'),
        'src/clash.ts': lines('her line'),
        'src/new.ts': lines('brand new'),
      },
      'second',
    );
    at.pulled = run(at.root, 'pull', at.upstream, at.second);
  });

  const here = (path) => readFileSync(join(at.root, path), 'utf8');
  const receipt = (path) =>
    JSON.parse(readFileSync(join(at.root, 'harvest.json'), 'utf8')).files.find(
      (f) => f.path === path,
    );

  it('takes her new bytes where nothing changed here', () => {
    expect(here('src/untouched.ts')).toBe(lines('one', 'two', 'three'));
    expect(receipt('src/untouched.ts').commit).toBe(at.second);
  });

  it('merges three ways where both sides changed different lines', () => {
    expect(here('src/both.ts')).toBe(NOTICE + lines('ALPHA', 'beta', 'gamma', 'delta', 'EPSILON'));
    expect(receipt('src/both.ts').blob).toBe(
      git(at.upstream, 'rev-parse', `${at.second}:src/both.ts`),
    );
  });

  it('leaves a conflict marked, and fails, where both changed the same line', () => {
    expect(here('src/clash.ts')).toContain('<<<<<<< here');
    expect(here('src/clash.ts')).toContain('her line');
    expect(at.pulled.code).toBe(1);
  });

  it('keeps the receipt of a file she removed, and lists what she added without taking it', () => {
    expect(receipt('src/gone.ts').commit).toBe(at.first);
    expect(at.pulled.out).toMatch(/gone upstream\s+src\/gone\.ts/);
    expect(at.pulled.out).toMatch(/new upstream\s+src\/new\.ts {2}\(not taken\)/);
    expect(receipt('src/new.ts')).toBeUndefined();
  });

  it('still checks the notice on what was merged', () => {
    expect(run(at.root, 'check').out).toContain('modified  src/both.ts');
  });
});
