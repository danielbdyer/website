# Working in the planner

This is Danny's private planner: a medium designed to receive presence, reflection and attention. It was harvested from Sarah Drasner's badumching (Apache-2.0) and is being rebuilt on the fabric, the event-log foundation specified in Danny's house repository (`danielbdyer/website`).

Read these first:

- [EPIC.md](./EPIC.md): the current epic, its phases, and what stays true;
- [HARVEST.md](./HARVEST.md): what came from Sarah, what was left behind, and the rule for changing it;
- in `danielbdyer/website`: `CLAUDE.md` for the soul of the place, `AGENTS.md` for Danny's standing directives, `FABRIC.md` and `CORPUS.md` for the foundation this sinks onto.

## How to work here

- **Keep the flow.** Writing something down never asks for structure, never makes the person look away from what they're writing, and never loses a keystroke. When a change trades any of that for capability, it's the wrong change.
- **Measure the write path.** Any change that touches how typing reaches storage runs `npm run bench` and reports p50, p95 and p99 against the 16 ms budget, with the machine named.
- **Keep the harvest honest.** A harvested file you change gets a one-line notice at its top: `Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.` Then `npm run harvest:check` passes. Taking more from upstream goes through `scripts/harvest.mjs take`, never by copy and paste.
- **Stand on what's solved.** Sarah's modules are small, pure where they can be, and commented in plain language. Extend them in the same voice before replacing them. Where a replacement is due (Supabase, for one), make it one visible diff.
- **Documents before code, in the same change.** A change of intent goes into EPIC.md, or the fabric's specs, before or alongside the code.
- **Names are Danny's.** Propose them; don't settle them. `planner` is a placeholder.
- **Speak plainly to Danny.** Say what passed, what failed and what was left undone, with numbers where there are numbers.
