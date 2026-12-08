#!/usr/bin/env node
// The harvest: files taken from badumching (Sarah Drasner, Apache-2.0) byte for byte, from a pinned
// upstream commit, with a receipt for each. See HARVEST.md.
//
//   node scripts/harvest.mjs take <upstream-clone> <commit> <path>...   copy files, add receipts
//   node scripts/harvest.mjs check                                         what has changed here
//   node scripts/harvest.mjs pull <upstream-clone> <commit>                take her later work in
//
// A receipt names the upstream path, the commit, and the git blob id the file had there. Bytes are
// read from the commit itself (git show), never from a working tree, so the receipt is exact.
//
// `check` compares each harvested file's blob id with its receipt: unchanged, modified, or removed.
// A modified file that can carry a comment must carry the notice (Apache-2.0 §4(b)); check fails
// when one does not.
//
// `pull` brings Sarah's later work in. A receipt's blob is the version a file started from here, so
// it is the merge base: a file unchanged here takes her new bytes; a file changed on both sides is
// merged three ways (git merge-file), and a conflict is left marked in the file for a person to
// settle. Each receipt then moves to the new commit. Files she added since are listed, not taken;
// `take` brings one in on purpose.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST = join(ROOT, 'harvest.json');
const NOTICE_MARK = 'Modified from badumching';
const COMMENTABLE = /\.(ts|tsx|js|mjs|css|html)$/;

const git = (args, opts = {}) => execFileSync('git', args, { maxBuffer: 1 << 26, ...opts });
const blobOf = (file) => git(['hash-object', file], { cwd: ROOT }).toString().trim();
const bytesOf = (clone, blob) => git(['-C', clone, 'cat-file', 'blob', blob]);
const isBinary = (...buffers) => buffers.some((buffer) => buffer.includes(0));

const readManifest = () =>
  existsSync(MANIFEST)
    ? JSON.parse(readFileSync(MANIFEST, 'utf8'))
    : { upstream: 'https://github.com/sdras/badumching', license: 'Apache-2.0', files: [] };

const writeManifest = (manifest) => {
  const files = [...manifest.files].sort((a, b) => a.path.localeCompare(b.path));
  writeFileSync(MANIFEST, JSON.stringify({ ...manifest, files }, null, 2) + '\n');
};

/** The tree at a commit, as a map from path to blob id. */
const treeOf = (clone, commit) =>
  new Map(
    git(['-C', clone, 'ls-tree', '-r', commit])
      .toString()
      .trim()
      .split('\n')
      .map((line) => {
        const [meta, path] = line.split('\t');
        return [path, meta.split(' ')[2]];
      }),
  );

function take(clone, commit, paths) {
  const manifest = readManifest();
  const tree = treeOf(clone, commit);
  const taken = paths.map((path) => {
    const blob = tree.get(path);
    if (!blob) throw new Error(`${path} is not in ${commit}`);
    const target = join(ROOT, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, git(['-C', clone, 'show', `${commit}:${path}`]));
    if (blobOf(path) !== blob) throw new Error(`${path}: bytes differ from the upstream blob`);
    return { path, commit, blob };
  });
  const kept = manifest.files.filter((f) => !paths.includes(f.path));
  writeManifest({ ...manifest, files: [...kept, ...taken] });
  console.log(`took ${paths.length} file(s) from ${commit}`);
}

function check() {
  const { files } = readManifest();
  const rows = files.map((f) => {
    const here = join(ROOT, f.path);
    const state = !existsSync(here)
      ? 'removed'
      : blobOf(f.path) === f.blob
        ? 'unchanged'
        : 'modified';
    const noticed =
      state !== 'modified' ||
      !COMMENTABLE.test(f.path) ||
      readFileSync(here, 'utf8').includes(NOTICE_MARK);
    return { ...f, state, noticed };
  });
  const count = (s) => rows.filter((r) => r.state === s).length;
  for (const r of rows.filter((r) => r.state !== 'unchanged'))
    console.log(`${r.state.padEnd(9)} ${r.path}${r.noticed ? '' : '  ← missing the notice'}`);
  console.log(
    `${count('unchanged')} unchanged, ${count('modified')} modified, ${count('removed')} removed, of ${rows.length} harvested`,
  );
  const missing = rows.filter((r) => !r.noticed);
  if (missing.length > 0) {
    console.error(`${missing.length} modified file(s) lack the notice "${NOTICE_MARK}"`);
    process.exit(1);
  }
}

/** One receipt, brought forward to `commit`: what happened to the file, and its new receipt. */
function pullOne(clone, commit, tree, f, scratch) {
  const theirs = tree.get(f.path);
  const here = join(ROOT, f.path);
  const forward = { ...f, commit, blob: theirs };
  if (!theirs) return { state: 'gone upstream', receipt: f };
  if (theirs === f.blob) return { state: 'same upstream', receipt: forward };
  if (!existsSync(here)) return { state: 'removed here', receipt: forward };
  if (blobOf(f.path) === f.blob) {
    writeFileSync(here, bytesOf(clone, theirs));
    return { state: 'taken', receipt: forward };
  }
  const base = bytesOf(clone, f.blob);
  const next = bytesOf(clone, theirs);
  if (isBinary(base, next, readFileSync(here)))
    return { state: 'binary, both changed', receipt: f };
  const basePath = join(scratch, 'base');
  const nextPath = join(scratch, 'next');
  writeFileSync(basePath, base);
  writeFileSync(nextPath, next);
  const labels = [
    '-L',
    'here',
    '-L',
    `badumching ${f.commit.slice(0, 7)}`,
    '-L',
    `badumching ${commit.slice(0, 7)}`,
  ];
  try {
    writeFileSync(here, git(['merge-file', '-p', ...labels, here, basePath, nextPath]));
    return { state: 'merged', receipt: forward };
  } catch (error) {
    // merge-file exits with the number of conflicts and still prints the merged text, marked.
    writeFileSync(here, error.stdout);
    return { state: 'conflicted', receipt: forward };
  }
}

function pull(clone, commit) {
  const manifest = readManifest();
  const tree = treeOf(clone, commit);
  const scratch = mkdtempSync(join(tmpdir(), 'harvest-'));
  const results = manifest.files.map((f) => ({
    path: f.path,
    ...pullOne(clone, commit, tree, f, scratch),
  }));
  writeManifest({ ...manifest, files: results.map((r) => r.receipt) });

  const known = new Set(
    [...new Set(manifest.files.map((f) => f.commit))].flatMap((c) => [...treeOf(clone, c).keys()]),
  );
  const added = [...tree.keys()].filter((path) => !known.has(path));
  for (const r of results.filter((r) => r.state !== 'same upstream'))
    console.log(`${r.state.padEnd(20)} ${r.path}`);
  for (const path of added) console.log(`${'new upstream'.padEnd(20)} ${path}  (not taken)`);
  const count = (s) => results.filter((r) => r.state === s).length;
  console.log(
    `${count('taken')} taken, ${count('merged')} merged, ${count('conflicted')} conflicted, ` +
      `${count('same upstream')} unchanged upstream, ${added.length} new upstream, of ${results.length} harvested`,
  );
  if (count('conflicted') + count('binary, both changed') > 0) {
    console.error('settle the conflicts marked above, then run check');
    process.exit(1);
  }
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'take') take(rest[0], rest[1], rest.slice(2));
else if (cmd === 'check') check();
else if (cmd === 'pull') pull(rest[0], rest[1]);
else {
  console.error(
    'usage: harvest.mjs take <clone> <commit> <path>... | check | pull <clone> <commit>',
  );
  process.exit(2);
}
