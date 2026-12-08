# The harvest

The planner began on 2026-12-08 as a harvest from [badumching](https://github.com/sdras/badumching), a weekly planner by Sarah Drasner, licensed under Apache-2.0, into a private repository of its own. The same day it moved into Danny's house at `apps/planner`, with that history (the house's `DECISIONS.md` D-008). Only the parts this planner keeps were taken. The rest were left where they are.

## How it was taken

- From one upstream commit: `4b8f8c049d54aa3e3faaeab23de1026ef491d28f` (2026-11-20).
- Each file byte for byte, read out of that commit with `git show`, never from a working copy.
- `harvest.json` holds a receipt for each file: its path, the commit, and the git blob id it had there. A file that still matches its receipt is exactly Sarah's.
- The harvest commits hold the harvested files unchanged. The only things in them that are ours are `NOTICE`, `README.md`, this file, `harvest.json` and `scripts/harvest.mjs`. The first is a receipt, not a working app: some of its files import parts the second one took. From the second on, the code compiles, Sarah's 145 tests pass, and it builds. Every change after the harvest is a visible diff.

## Checking it

```bash
pnpm --filter @dbd/planner harvest:check
```

This lists each harvested file as unchanged, modified or removed. It fails if a modified file that can carry a comment lacks the notice (Apache-2.0 §4(b)). Anyone can confirm a receipt against upstream: `git -C <badumching clone> ls-tree 4b8f8c0 <path>` prints the same blob id.

## Taking her later work

```bash
node scripts/harvest.mjs pull <badumching clone> <commit>
```

Each receipt's blob is the version a file started from here, so it is the merge base. A file unchanged here takes her new bytes. A file changed on both sides is merged three ways (`git merge-file`), and a conflict is left marked in the file for a person to settle; the command fails until then. Each receipt moves to the new commit. Files she has added since are listed and not taken.

```bash
node scripts/harvest.mjs take <badumching clone> <commit> <path>...
```

This takes a file on purpose, with its own receipt, so nothing left behind is more than one command away. Both run from `apps/planner`.

## Changing it

A harvested file changed here carries the notice, and from then the house's whole lint bar holds it (the ratchet in the root `eslint.config.js`). The house's formatter and style lint skip harvested files, so a diff shows only what changed and her later work still merges.

## What was kept

All of Sarah's source code, unchanged, and `public/llms.txt`, which describes the page's agent tools and is read by their tests.

The first receipt took 83 files and left whole features behind. The second, the same day, took the rest of the code on Danny's word: keep it now, filter it later. Filtering is part of making the planner its own, and each removal will be a visible diff.

- **Kept for now, to be filtered later:** social pages, post mining, campaigns, kickoff, Gantt timelines, workback, kanban boards, calendar import and screenshot import.
- **Replaced 2026-12-08:** Supabase sync (`sync.ts`, `supabase.ts`, `AccountSettings.tsx`, `Handoff.tsx`, the sidebar's `AccountGroup.tsx`, and their tests `sync.test.ts` and `emailToken.test.ts`) were removed in one change, with `@supabase/supabase-js`. Cloudflare took their place (EPIC.md Phase 2): the planner's Worker in `worker/`, and the device's side in `src/sync/`. `harvest.mjs check` lists them as removed. A build without a server runs on the device alone, as Sarah's did without Supabase settings.

## Changed in the move into the house

- `package-lock.json` was removed: the workspace's `pnpm-lock.yaml` holds the planner's dependencies now.
- `package.json` (already changed for the bench): the package is `@dbd/planner`; Vite moved to 8, Vitest to 4 and the React plugin to 6, clearing the advisories the house's audit gate fails on; `impeccable`, the tool behind Sarah's design reviews, was dropped with the reviews it served; `@supabase/server` was dropped with the `supabase/` functions it served, which were left behind.

## What was left behind, and why

| Left behind | Why |
|---|---|
| The rimshot icons, `PRODUCT.md`, `DESIGN.md`, the README | Sarah's identity and her product's own documents. Her name for the app and the mark drawn in code remain in harvested files until the planner has its own. |
| The default cover photo, `public/covers/week.jpg` | Its source and license aren't stated, so it isn't ours to take. The app falls back to an accent gradient. |
| `supabase/` (the SQL setup) and `.env.example` | Setup for a backend being replaced |
| Design-review records, the impeccable skill, the Codex hooks, `skills-lock.json` | Sarah's tooling, and third-party work that wasn't hers to give |
| `netlify.toml`, `public/sw.js` | Hosting, and an old install path this planner never had |
