# Working in the planner

This is Danny's planner: a medium designed to receive presence, reflection and attention. It was harvested from Sarah Drasner's badumching (Apache-2.0). It lives in the house at `apps/planner` (`DECISIONS.md` D-008) and is being rebuilt on the fabric, the event-log foundation in `packages/fabric`. Its code is public, like the rest of the house. What Danny writes in it never enters git.

Read these first:

- at the house's root: `CLAUDE.md` for the soul of the place, `AGENTS.md` for Danny's standing directives, and `FABRIC.md` and `CORPUS.md` for the foundation this sinks onto;
- [EPIC.md](./EPIC.md): the current epic, its phases, and what stays true;
- [HARVEST.md](./HARVEST.md): what came from Sarah, what was left behind, and the rules for changing it;
- [GLOSSARY.md](./GLOSSARY.md): the planner's words, for code, comments and agent-facing text.

## How to work here

- **Agents represent Danny's meaning.** The planner's agents and its MCP server tend his meaning graph on his behalf: they propose, and he decides. `DECISIONS.md` D-014 keeps his words on this and the six commitments every change here keeps.
- **Keep the flow.** Writing something down never asks for structure, never makes the person look away from what they're writing, and never loses a keystroke. When a change trades any of that for capability, it's the wrong change.
- **Measure the write path.** Any change that touches how typing reaches storage runs `pnpm --filter @dbd/planner bench` and reports p50, p95 and p99 against the 16 ms budget, with the machine named.
- **Keep the harvest honest.** A harvested file you change gets a one-line notice at its top: `Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.` Then `pnpm planner:check` passes: the receipts, Sarah's lint, the types and the tests. Her later work comes in through `scripts/harvest.mjs pull`, and a file she adds through `take`, never by copy and paste.
- **Bring what you touch to the house's bar.** A harvested file that carries the notice is held to the house's whole lint bar, through the ratchet in the root `eslint.config.js`. Danny wants every function that fails the bar rewritten in time, so touching a file brings all of it to the bar in the same change. For the large ones (the store, `BlockItem`), do the rewrite first, as a change of its own, so the history reads rewrite, then feature. A file written here from the start meets the bar from birth.
- **Leave her formatting.** The house's formatter skips her files, so a diff shows only what changed and her later work still merges. A file rewritten whole can take the house's format on purpose, in a commit of its own.
- **Stand on what's solved.** Sarah's modules are small, pure where they can be, and commented in plain language. Extend them in the same voice before replacing them. Where a replacement is due (Supabase, for one), make it one visible diff.
- **Documents before code, in the same change.** A change of intent goes into EPIC.md, or into the house's specs and `DECISIONS.md`, before or alongside the code.
- **Names are Danny's.** Propose them; don't settle them. `planner` is a placeholder.
- **Use the glossary's words.** Name functions for what they do and types for what they are, and write comments as plain sentences (AGENTS.md directive 19). Tool descriptions and other text an agent reads follow the same rules.
- **Speak plainly to Danny.** Say what passed, what failed and what was left undone, with numbers where there are numbers.
