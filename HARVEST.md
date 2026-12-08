# The harvest

This repository began on 2026-12-08 as a harvest from [badumching](https://github.com/sdras/badumching), a weekly planner by Sarah Drasner, licensed under Apache-2.0. Only the parts this planner keeps were taken. The rest were left where they are.

## How it was taken

- From one upstream commit: `4b8f8c049d54aa3e3faaeab23de1026ef491d28f` (2026-11-20).
- Each file byte for byte, read out of that commit with `git show`, never from a working copy.
- `harvest.json` holds a receipt for each file: its path, the commit, and the git blob id it had there. A file that still matches its receipt is exactly Sarah's.
- The first commit of this repository holds the harvested files unchanged. The only things in it that are ours are `NOTICE`, `README.md`, this file, `harvest.json` and `scripts/harvest.mjs`. That commit is a receipt, not a working app: some kept files still import parts that were left behind. Every change after it is a visible diff.

## Checking it

```bash
node scripts/harvest.mjs check
```

This lists each harvested file as unchanged, modified or removed. It fails if a modified file that can carry a comment lacks the notice (Apache-2.0 §4(b)). Anyone can confirm a receipt against upstream: `git -C <badumching clone> ls-tree 4b8f8c0 <path>` prints the same blob id.

## Taking more later

```bash
node scripts/harvest.mjs take <badumching clone> <commit> <path>...
```

This takes more files the same way, each with its own receipt, so nothing left behind is more than one command away.

## What was kept

- **The week:** the day cards, Notes, the intention line, the Monday rollover, the archive, the weekly review and the week's celebration.
- **Pages** as lists, documents and journals, with covers, tables and a month calendar on a page.
- **The editor:** blocks, paste, formatting, selection, the command palette and search.
- **Voice and chat** through Gemini Live, and the agent tools the page offers (WebMCP).
- **Goals, routines and the capacity readout, for now.** They reach deep into the editor, and softening them is part of making this planner its own.
- **Sarah's three-way merge** (`merge.ts`), which the event log will stand on.

## What was left behind, and why

| Left behind | Why |
|---|---|
| Social pages, post mining, campaigns, kickoff, Gantt timelines, workback, kanban boards | Built for Sarah's work and publishing life |
| Supabase sync, accounts, the sign-in handoff, `supabase/` | Being replaced by Cloudflare |
| Calendar import (Google, Outlook) and meeting prep | Work-calendar plumbing; can be harvested later if wanted |
| Screenshot import | A model inside the app reading screenshots; not part of this planner's first shape |
| The name, the rimshot mark, the icons, `PRODUCT.md`, `DESIGN.md`, the README, `llms.txt`, the default cover photo | Sarah's identity and her product's own documents |
| Design-review records, the impeccable skill, the Codex hooks, `skills-lock.json` | Sarah's tooling, and third-party work that wasn't hers to give |
| `netlify.toml`, `public/sw.js` | Hosting, and an old install path this planner never had |
