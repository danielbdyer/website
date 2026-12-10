#!/usr/bin/env node
// Lists lines that use a phrasing AGENTS.md directive 19 asks the house to avoid, with the file, the
// line number and an example of the phrasing. The phrasings are in apps/planner/src/agent/prose.ts,
// where the planner also uses them to refuse an agent's comment. A line listed here is one to read
// again: a plain list can match, and Danny's own words are listed like anyone's. It always exits 0.
//
//   pnpm prose              lines added on this branch since it left origin/main, and new files
//   pnpm prose <files...>   every line of the files given

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { findProsePatterns } from '../apps/planner/src/agent/prose.ts';

const EXTENSIONS = /\.(md|mdx|ts|tsx|js|mjs|css|html|rs)$/u;
const OWN_SOURCES = new Set([
  'apps/planner/src/agent/prose.ts',
  'apps/planner/src/agent/prose.test.ts',
  'scripts/prose-net.test.mjs',
]);

/** Returns the lines a unified diff with no context adds, with their files and line numbers. */
export const addedLines = (diff) => {
  const lines = [];
  let file = '';
  let next = 0;
  for (const row of diff.split('\n')) {
    if (row.startsWith('+++ ')) file = row.replace(/^\+\+\+ (b\/)?/u, '');
    else if (row.startsWith('@@')) next = Number(/\+(\d+)/u.exec(row)?.[1] ?? 0);
    else if (row.startsWith('+')) lines.push({ file, line: next++, text: row.slice(1) });
  }
  return lines;
};

/** Returns every line of a file's text, numbered from 1. */
export const fileLines = (file, text) =>
  text.split('\n').map((line, index) => ({ file, line: index + 1, text: line }));

/** Returns one row of the listing for each phrasing found on each line. */
export const findings = (lines) =>
  lines
    .filter(({ file }) => EXTENSIONS.test(file) && !OWN_SOURCES.has(file))
    .flatMap(({ file, line, text }) =>
      findProsePatterns(text).map((match) => ({
        file,
        line,
        example: match.example,
        text: text.trim(),
      })),
    );

const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const branchLines = () => {
  const base = git('merge-base', 'origin/main', 'HEAD').trim();
  const untracked = git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean);
  return [
    ...addedLines(git('diff', base, '--unified=0', '--no-color', '--no-ext-diff')),
    ...untracked.flatMap((file) => fileLines(file, readFileSync(file, 'utf8'))),
  ];
};

const main = () => {
  const paths = process.argv.slice(2);
  const lines =
    paths.length === 0
      ? branchLines()
      : paths.flatMap((file) => fileLines(file, readFileSync(file, 'utf8')));
  const rows = findings(lines);
  rows.forEach(({ file, line, example, text }) =>
    console.log(`${file}:${String(line)}  [${example}]  ${text.slice(0, 140)}`),
  );
  const files = new Set(rows.map((row) => row.file)).size;
  console.log(
    rows.length === 0
      ? 'No phrasings to look at.'
      : `${String(rows.length)} lines to read again, in ${String(files)} files.`,
  );
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
