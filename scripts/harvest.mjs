#!/usr/bin/env node
// The harvest: files taken from badumching (Sarah Drasner, Apache-2.0) byte for byte, from one
// pinned upstream commit, with a receipt for each. See HARVEST.md.
//
//   node scripts/harvest.mjs take <upstream-clone> <commit> <path>...   copy files, add receipts
//   node scripts/harvest.mjs check                                         what has changed since
//
// A receipt names the upstream path, the commit, and the git blob id the file had there. Bytes are
// read from the commit itself (git show), never from a working tree, so the receipt is exact.
// `check` compares each harvested file's blob id with its receipt: unchanged, modified, or removed.
// A modified file that can carry a comment must carry the notice (Apache-2.0 §4(b)); check fails
// when one does not.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(new URL(import.meta.url).pathname), '..')
const MANIFEST = join(ROOT, 'harvest.json')
export const NOTICE_MARK = 'Modified from badumching'
const COMMENTABLE = /\.(ts|tsx|js|mjs|css|html)$/

const git = (args, opts = {}) => execFileSync('git', args, { maxBuffer: 1 << 26, ...opts })
const blobOf = (file) => git(['hash-object', file], { cwd: ROOT }).toString().trim()
const readManifest = () =>
  existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : { upstream: 'https://github.com/sdras/badumching', license: 'Apache-2.0', files: [] }

function take(clone, commit, paths) {
  const manifest = readManifest()
  const tree = new Map(
    git(['-C', clone, 'ls-tree', '-r', commit]).toString().trim().split('\n').map((line) => {
      const [meta, path] = line.split('\t')
      return [path, meta.split(' ')[2]]
    }),
  )
  for (const path of paths) {
    const blob = tree.get(path)
    if (!blob) throw new Error(`${path} is not in ${commit}`)
    const target = join(ROOT, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, git(['-C', clone, 'show', `${commit}:${path}`]))
    if (blobOf(path) !== blob) throw new Error(`${path}: bytes differ from the upstream blob`)
    manifest.files = manifest.files.filter((f) => f.path !== path)
    manifest.files.push({ path, commit, blob })
  }
  manifest.files.sort((a, b) => a.path.localeCompare(b.path))
  writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`took ${paths.length} file(s) from ${commit}`)
}

function check() {
  const { files } = readManifest()
  const rows = files.map((f) => {
    const here = join(ROOT, f.path)
    const state = !existsSync(here) ? 'removed' : blobOf(f.path) === f.blob ? 'unchanged' : 'modified'
    const noticed = state !== 'modified' || !COMMENTABLE.test(f.path) || readFileSync(here, 'utf8').includes(NOTICE_MARK)
    return { ...f, state, noticed }
  })
  const count = (s) => rows.filter((r) => r.state === s).length
  for (const r of rows.filter((r) => r.state !== 'unchanged')) console.log(`${r.state.padEnd(9)} ${r.path}${r.noticed ? '' : '  ← missing the notice'}`)
  console.log(`${count('unchanged')} unchanged, ${count('modified')} modified, ${count('removed')} removed, of ${rows.length} harvested`)
  const missing = rows.filter((r) => !r.noticed)
  if (missing.length) {
    console.error(`${missing.length} modified file(s) lack the notice "${NOTICE_MARK}"`)
    process.exit(1)
  }
}

const [cmd, ...rest] = process.argv.slice(2)
if (cmd === 'take') take(rest[0], rest[1], rest.slice(2))
else if (cmd === 'check') check()
else {
  console.error('usage: harvest.mjs take <clone> <commit> <path>... | check')
  process.exit(2)
}
