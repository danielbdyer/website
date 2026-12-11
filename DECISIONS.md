# Decisions

*The house's decision log: one entry per architectural decision, with the alternatives it rejected and why, so a later session inherits a reason and not a pile. Opened 2026-09-06 at the corpus charter's ask (`CORPUS.md` §7: "ADRs for every architectural decision, with the rejected alternatives and why. A rejected alternative recorded is worth more than an alternative silently absent"; §8: written "where the next session will find it — the repo's existing decision log; do not invent a second one"). The house had no single log before this file; its decisions lived inline, in each spec's "Held questions, resolved" and in `BACKLOG.md`'s triggers. Those stay where they are and are not migrated by hand; a decision that is revisited is re-recorded here in the commit that revisits it. The engine's `DECISIONS.md` is the format's precedent.*

*An entry is a number, a title, the decision in one line, the reason, the alternatives with why each was not taken, and what would reopen it. Entries are never edited after the fact; a change is a new entry that supersedes by number.*

---

## D-001 · The instrument before the feature

**Decision.** The fabric measures R(t) — retrievals where a later act of the same session used a candidate another session made — before any retrieval feature is built to raise it. The measure is a pure fold over two event kinds, `retrieval.surfaced` and the citations in `reflection.recorded` and `patch.proposed`, and it is reported in `describe`, in the README, and in the start hook's first lines.

**Because.** The corpus charter's invariant governs everything (`CORPUS.md` §0), and a feature without a measured effect on retrieval-and-use is a guess.

**Alternatives.**

- *Measure use by an explicit `used` flag the session sets.* Rejected for now: a flag the session must remember to set is convention, and the citation the session already writes is a signal it has a reason to give. Held as the sharper measure (`FABRIC.md` §"Held", "The use signal beyond citation").
- *Count any citation as a use.* Rejected: a session citing its own fresh reflection is not the corpus compounding; the definition requires a context other than the creation context, so the maker's session must differ.
- *Log retrievals only in `slice`.* Rejected: `recall` and the start hook's memory print surface memory too, and a retrieval that is not logged makes the measure lie by omission (INV-FAB-010).

**Reopens when.** The first session reports a retrieval that helped and was not cited, or one that was cited and did not help.

## D-002 · Provenance at the schema, not by convention

**Decision.** Every event's actor is a string in a closed grammar (`runtime`, `author:<space>`, `agent:<session>`, `import:<source>`), and an agent event without a non-empty `because` fails to parse. Every verb asks for a `because` in its input, and the receipt carries it.

**Because.** The charter's §1: "an agent event without a `because` is rejected at the schema level, not by convention." A refinement on the event union is the smallest thing that makes the violation unrepresentable in the file log.

**Alternatives.**

- *Require `because` only on proposal events (bridge, patch, reflection) and not on observations.* Rejected: an observation's `because` is the context of the retrieval, which is exactly what R(t) needs to be interpretable; it is also one sentence per call, which is the cost the charter accepted.
- *A structured actor object (`{ kind, id }`) instead of a prefixed string.* Rejected: the string is what the JSON-lines file already holds, the grammar is one regular expression, and every existing event with actor `runtime` stays valid without migration.
- *Reflect's `because` as its own field beside `attempted`.* Rejected: they would be the same sentence twice; `attempted` is the because.

**Reopens when.** A second kind of author appears, or an import adapter needs more than a source name.

## D-003 · The verbs' signatures moved while nothing was blessed

**Decision.** Adding `because` to every verb's input changed six input schemas; the unblessed log was regenerated so each verb node carries its current schema, rather than proposing six new verbs.

**Because.** INV-FAB-007 freezes a signature at blessing, and nothing is blessed; the log held only proposals. Regenerating an unblessed proposal is the same move Phase 2 and Phase 5 made and is recorded so the next session does not mistake it for editing history.

**Alternatives.**

- *Propose `slice2`, `recall2`, and so on.* Rejected: the doctrine that a change is a new verb protects a blessed signature, and none exists yet; six retired-before-blessed verbs would be noise.

**Reopens when.** The first verb is blessed. From that day a schema change is a new verb, without exception.

## D-004 · Property tests with fast-check

**Decision.** `fast-check` enters as a dev dependency of `@dbd/fabric` for the four properties the charter names: fold determinism, portable-format identity, blessed-versus-proposed, and provenance completeness, each over generated logs.

**Because.** A hand-written log tests the case its author imagined; the charter asks for the property. `fast-check` is the property-testing library the TypeScript ecosystem has settled on, it is a test-time dependency only, and its removal cost is three test blocks.

**Alternatives.**

- *Hand-rolled generators with a seeded random.* Rejected: shrinking is the part worth having and the part not worth writing.
- *Effect's own `Arbitrary` from `@effect/schema`.* Rejected for now: the fabric's schemas are zod, and a second schema library for tests alone is a dependency for a dependency.

**Reopens when.** The fabric's schemas move to Effect Schema, if they do.

## D-005 · No capture surface yet

**Decision.** The charter's capture requirements (§2: p99 of 16 ms from first keystroke, zero structure, lossless, body-primary) are held rather than met, with a trigger, because the fabric has no capture surface: the author captures in an editor into git, and the agent's `reflect` is structured by design and is not capture.

**Because.** Building a capture path to hit a latency number nobody has asked to use would be a feature shipped as a guess (§0). The smallest real version is named in `FABRIC.md` §"Held" so it is not lost.

**Alternatives.**

- *Treat `reflect` as capture and measure it.* Rejected: `reflect` demands structure (attempted, observed); the charter forbids required structure at capture.
- *Treat the vault's `inbox/` as the capture surface.* Rejected for this repository: it is the vault's, and its latency is the author's editor's.

**Reopens when.** Danny says he wants to capture through the fabric.

## D-006 · The fold is quadratic, and that is a held cost with a number

**Decision.** The projection stays a pure fold with immutable maps, copied on every event, and the runtime re-folds the whole log on every call. This is recorded as a measured cost, not fixed, with the trigger below.

**Because.** Measured on 2026-09-06 in this container (Node 22, in-memory log, one process): at 214 events the fold's p95 is 2.3 ms and a `slice` call end to end is 8.1 ms; at 2,014 events the fold is 213 ms and a `slice` is 595 ms. Ten times the events, a hundred times the time: each `withEntry` copies a map, so the fold is O(n²) in reflections. The charter's §3 asks for a p95 of 100 ms on lexical-plus-graph retrieval; the fabric meets it below roughly a thousand events and fails it above. Today the log holds twenty-one events, and a session writes about ten, so the ceiling is roughly a hundred sessions away. Fixing it now would be a feature shipped ahead of its measurement.

**Alternatives.**

- *Mutable accumulators inside `project`, pure at the boundary.* The likely fix: one file joins the rim with a `@bigO` note, and the fold becomes O(n). Held until the trigger.
- *A cached projection in the runtime, advanced on append.* Also likely, and it removes the O(n) re-read of the file log per call; it is the ActiveGraph "runtime over the log" the spec already holds.
- *Persistent (structurally shared) maps.* Rejected: a dependency for a problem a hundred sessions away.

**Reopens when.** The real log's fold p95 crosses 100 ms, which the bench above places near a thousand events; or the first session that notices a slow `slice`.

## D-007 · Capture through a harvested planner, on the fabric's envelope

**Decision.** D-005's trigger fired on 2026-12-08: Danny wants to capture through the fabric. The surface is a planner harvested from Sarah Drasner's badumching (Apache-2.0) into a private sibling repository, `danielbdyer/planner`, not a `note` verb in this one. Its first phase lays the fabric's event envelope beneath it: every change is an event in a per-person append-only log, kept local first. A Durable Object per tenant on Cloudflare then replaces its Supabase sync, and the fabric later reads it as a source. Supersedes D-005.

**Because.** Capture needs a surface that is always open. `CORPUS.md` §2 measured the fabric's terminal at 1.34–1.42 s to start, against a 16 ms budget. The planner's flow is a solved problem in daily use: open the week, type, it saves as you type, and what's unfinished comes back on Monday. Standing on it is cheaper and truer than building a capture surface from nothing.

Measured on the harvest (2026-12-08, 4 vCPU container, headless Chromium, `bench/keystroke.mjs` in the planner):

- editing an item persists at p99 2.1 ms fresh, 4.7 ms after a year and 15.8 ms after five, because each keystroke rewrites the whole document, about 5 ms per megabyte;
- a new item typed on its "+ Add" line stays in memory until Enter.

In an append-only log, a keystroke costs the size of the keystroke.

**Alternatives.**

- *A `note` verb in the fabric, called from the terminal or a session.* Rejected as the surface: the terminal's cold start is two orders of magnitude over budget, and a session isn't always open. The verb may still exist, as the fabric's way to receive a note from elsewhere.
- *A fork of badumching on GitHub that tracks upstream.* Rejected by Danny in favor of a private copy, harvested by receipt with attribution, which leaves the most room to make it his. Upstream fixes can still be taken by receipt.
- *Sarah's full history imported, then pruned.* Rejected: the parts left behind would stay in history. A harvest by receipt records each file's upstream blob id, keeps provenance exact, and leaves the rest where it is.
- *The planner writing to this repository's file log.* Rejected: a JSONL file in git can't take a write per keystroke from a browser, and D-006's fold would cross its trigger within an afternoon of typing. The planner shares the envelope, not the store, and its projection advances one event at a time.
- *Supabase kept.* Rejected: the house already deploys on Cloudflare (`wrangler.jsonc`), and a Durable Object per tenant is the fabric's "one log per tenant" with nothing to translate.

**Reopens when.** The planner's Phase 3 settles how the fabric reads it: a `planner` source kind changes a closed vocabulary, so it gets its own entry. Or capture wants a home other than the planner.

## D-008 · The planner comes into the house

**Decision.** The planner leaves its private repository and lives here, at `apps/planner`, with its four commits of history. Danny approved it on 2026-12-08, with eight risks named and accepted. This supersedes D-007 where D-007 placed the planner in `danielbdyer/planner`; the rest of D-007 stands. `FABRIC.md`'s rule that a private sibling stays in its own repository gives way for the planner, on Danny's word: "My rule supersedes whatever is in FABRIC and I'm continuing to shift gears in my life to want something that just works already using an off-the-shelf solution that can become progressively more and more mine."

**Because.** The aim is the best of both apps in one place, with Sarah Drasner's progress as the shortcut. In one workspace, the planner and the fabric share the envelope, the house's material and one Cloudflare account, with no package published in between. The code was always the publishable part. What Danny writes lives in his browser and, later, his Durable Object, and never enters git.

How it stands after the move:

- **Provenance by receipt.** Sarah's files stay byte for byte as harvested, each with its upstream blob id in `apps/planner/harvest.json`. Her license and a NOTICE crediting her travel with them, and a harvested file changed here carries a one-line notice saying so. `harvest.mjs pull` takes her later work in: each receipt's blob is the merge base, so a file unchanged here takes her new bytes, a file changed on both sides merges three ways, and a conflict is left marked for a person.
- **The ratchet.** Her code enters below the house's bar: 40 functions over the 80-line limit, the longest 948 lines, in the store. `eslint.config.js` ignores a harvested file until it carries the notice; from then the house's whole bar holds it. A trial on three files found 2, 19 and 80 findings, so the bar is more than line counts. This is `CATHEDRALS.md` Preferences §5, a rim named file by file. Danny's direction: in time, every function that fails the bar is rewritten to meet it, until the ignore list is empty and the planner is all his, with its provenance still legible in the receipts and the notices. Files written here from the start meet the bar from birth.
- **Her formatting stays.** Prettier and stylelint skip her files, so a change to one reads as the change it is, and her later work still merges. A file rewritten whole can take the house's format on purpose, in a commit of its own.
- **Its own config and its own gate.** The planner keeps its Vite and Vitest configs and Sarah's oxlint, and runs in CI as the `planner` job: receipts, lint, types, 150 tests, build. Its toolchain moved to the house's majors (Vite 8, Vitest 4) in the move, because the house's audit gate fails on high advisories and Vite 6 and Vitest 3 carried them. It adds no advisory to the workspace. The keystroke bench after the move: p99 of 2.3 ms fresh, 4.8 ms at a year, 16.6 ms at five years (15.8 before the move, on a write path that did not change).
- **The site stays at the root.** `CATHEDRALS.md` Phase 4 keeps waiting, because the planner doesn't need the root. The site stays static; the planner's Worker deploys on its own when its Phase 2 comes.

**Alternatives.**

- *Stay a private sibling, held by submodule (`FABRIC.md` §"The Workspace").* Rejected by Danny. It keeps the code private and the rhythms separate, but sharing the envelope and the material would take published packages, and two toolchains would drift.
- *Sarah's full git history brought in (74 commits, all hers).* Rejected: it would add a 12.7 MB macOS binary from her design tooling to a repository of 3.5 MB, permanently, and would likely list her as a contributor to Danny's personal site. Receipts credit her without either.
- *A squashed subtree of her tree.* Rejected for the same binary, which is in the tree at the pinned commit.
- *Her code refactored to the bar in the move.* Rejected for now: it spends the whole shortcut at once, and every split file stops merging with her later work. The ratchet spends it file by file, as each is touched.
- *The house's formatter on her files.* Rejected: the first edit to any of them would rewrite the whole file and bury the change.

**Reopens when.** A harvested file is rewritten whole and wants the house's format; the ratchet's ignore list empties, the day the planner is all Danny's; or the planner needs the root, or a runtime the site must share. Held alongside, each until Danny's word: the license for what is written here, beside Sarah's Apache-2.0; and what the Microsoft sign-in library and three.js are used for.

## D-009 · The planner, a source the fabric reads

**Decision.** `SOURCE_KINDS` gains a fourth, closed member: `planner`. A planner source is a folder of markdown, one file per week (`weeks/<monday>.md`, this week and every archived one) and one per page that holds something (`pages/<page id>.md`). Each file carries frontmatter: `title`; `kind` (`week`, or the page's kind); `written` and `touched`, the first and last time anything in it was written, read off the log; `summary`, the week's intention or the page's first line; and `by`, the actors who wrote in it. The body is what Danny wrote, as he wrote it, under the day or the entry it sits in. Node ids are `planner/<path without .md>`, the same rule for the adapter and for qmd. The folder is rendered from the planner's log by `pnpm --filter @dbd/planner to-fabric`, reading the Worker's `GET /export`, or a file holding the same export. Its default home is `fabric/.memory/planner/`: ignored by git, rebuilt at will, never canonical. Like every source, it is proposed (`pnpm fabric propose source planner fabric/.memory/planner`) and read only once Danny blesses it.

**Because.** EPIC.md Phase 3: a session's `slice` and `recall` should see what Danny wrote, and the fabric should never ask him for structure to see it. The three sources the fabric reads already share one shape, markdown with frontmatter, and qmd indexes markdown by path. So the planner joins in that shape and needs no adapter of a new kind. The planner owns what its document means, so it does the rendering; the fabric reads a neutral folder and never imports the planner. A week is the unit Danny plans in, and it keeps a five-year planner to a few hundred nodes rather than tens of thousands. The log, not the document, says when something was written and by whom, so an agent's additions stay legible as an agent's.

**Alternatives.**

- *A node per item.* Rejected for now: tens of thousands of nodes over five years, each too small to mean much alone. A week holds its items in their days. Reopens if a session needs to cite one item.
- *The fabric reads the planner's log and folds it itself.* Rejected: the fabric would import the planner's document shape and its ops, and the dependency would run from the foundation up to an app.
- *Live reads from the Durable Object in every `slice`.* Rejected: a `slice` would wait on the network and need a credential in every session. A pull, run when wanted, keeps the fabric local and the session deterministic.
- *The rendered folder in git.* Rejected: what Danny writes never enters git (D-008).

**Reopens when.** A session needs one item rather than its week; or Danny wants the pull to run on its own (a session-start hook, or a schedule).

## D-010 · An MCP server for the planner

**Decision.** The planner's Worker serves a remote MCP server at `/mcp`, so Claude clients (chat, projects, Claude Code) can read and edit the planner for Danny. Scope, per Danny (2026-12-09): anything reading, authoring or editing.

- Read tools: `read_planner` (current week, goals pages, page list, archived weeks), `read_page`, `read_week`, `search`.
- Block tools: `add_blocks`, `update_block`, `move_block`, `remove_block`. A block can target a day, a page, a journal entry, a board column, a page's scheduled date, a parent block, or a goal.
- Page tools: `add_goal`, `add_page`, `rename_page`, `set_intention`.

Edits apply directly. Each edit is diffed into ops and appended to the log by the user's `PlannerRoom` as one `planner.changed` event with actor `agent:claude` and the agent's `reason` as `because` (INV-FAB-011). Connected devices receive it like any other event. Goals use the existing model: a `goal` block on a goals page, linked from other blocks by `goalId`. The core is pure and lives in `apps/planner/src/agent/`: `blocks.ts` (finding and replacing blocks), `read.ts` (views), `edits.ts` (edits) and `model.ts` (the data model, rendered into the server's instructions). The instructions describe the model only, not the user or their content.

Auth is an OAuth 2.1 server in the Worker (`@cloudflare/workers-oauth-provider`) with dynamic client registration and client ID metadata documents. Grants are stored in KV (`OAUTH_KV`). The consent page at `/authorize` stays behind Cloudflare Access, and the Worker re-verifies the Access token before showing it. A second Access application bypasses Access for `/mcp`, `/oauth/*` and `/.well-known/*`, which clients call from their own servers. `/mcp` accepts only access tokens issued by the planner's OAuth server, and the token's props name the tenant.

**Because.** Danny keeps parts of his life in Claude conversations and wants an agent there to keep the planner current without copying things over by hand. The first use is his care plan for a broken leg. MCP with OAuth is supported by every Claude client. Writing through the room as events keeps agent edits on the same path as typing: they sync, converge and carry an actor and a reason. Using the planner's existing model keeps agent edits indistinguishable in shape from Danny's own.

**Alternatives.**

- *Proposals that Danny approves before they apply.* Rejected by Danny ("It can be direct"). Every agent edit is a separate, attributed event in the log.
- *Cloudflare Access as the OAuth server.* Rejected for now: the library runs inside the Worker and needs only one extra Access application.
- *A separate model for agent-written items.* Rejected: the goals model already covers it.
- *Instructions that describe the user's context.* Rejected by Danny (2026-12-09). The instructions describe the data model; an agent reads the planner for content.

**Reopens when.** The planner gains typed blocks with fields (Tana-style supertags) that an agent should discover; the instructions are then rendered from the live schema. Or Danny wants to undo an agent edit from Claude, which needs an undo tool.

## D-011 · Discussions as separate events in the planner's log

**Decision.** Agents read what Danny writes through a schema and open discussions about it; Danny decides. The planner's log gains five event kinds, separate from the planner document, which they never change:

- `schema.defined`: a schema, with its id, the schema it came from, a note, its tags (each with fields) and its prompts. Anyone can define one; one an agent defines is used only once Danny chooses it.
- `schema.chosen`: the schema in use. Only Danny.
- `discussion.opened`: a discussion, with its id, the schema it reads with, its anchors (the blocks it is about, by id, with the text quoted) and its first comment.
- `discussion.commented`: a comment, with its text and any suggestions. A suggestion proposes one tag from the discussion's schema, with values for its fields, for one anchored block.
- `discussion.decided`: Danny's decision on one suggestion: accepted, declined or later. Only Danny. A later decision on the same suggestion replaces the earlier one in the projection, and both stay in the log.

The schema is data. The code that checks, folds and shows discussions (`apps/planner/src/discussion/`) never names a tag; it checks a suggestion against the schema its discussion was opened with. A starter schema, `v0`, is defined in code and used until Danny chooses another. Prompts are templates whose variables the planner fills from what is around a block; the variables are a fixed list in code, and a schema whose prompts use another is refused. The agent does the reasoning, through the MCP server's new tools (`read_schema`, `fill_prompt`, `list_new_blocks`, `read_discussions`, `open_discussion`, `add_comment`, `define_schema`). The Worker checks, stores and serves. Danny decides and replies in the planner's review panel, which shows at most three discussions at a time and never one that has waited fourteen days without an answer.

**Because.** Danny's direction on 2026-12-10: agents "decompose meaning" in what he writes and ask him follow-up questions, with him "the keeper of the notes as a final arbitration point"; the entity model "should shift under me," and its variants can be compared. And his choice of how to get there: "the progression of close-enough scaffolding can be how we iterate forward and refine," with machinery that exists "in a completely orthogonal way from the lens and schema." So what he wrote, what an agent thinks it means, and what he decided are three separate things in the log. A decision can't be read back out of a change to a block, and comparing two schemas needs to read decisions. EPIC.md held event kinds beyond the generic change until something needed them, and this does. Discussions point at block ids, not at tags, so two schemas that read the same block point at the same id and can be compared. Decisions by Danny alone are enforced at the event schema (INV-PLN-009), as the fabric enforces a `because` (D-002). "Discussion" is Danny's word, chosen over "annotation".

**Alternatives.**

- *Discussions inside the planner document, changed by `planner.changed` ops.* Rejected: a decision would be an op on a path, and its meaning would have to be read back out of the path. Every change from the panel would also go through Sarah's store, which is not yet at the house's bar.
- *Agents apply tags to blocks directly, as D-010's edits do.* Rejected: an interpretation Danny did not ask for waits for his decision. Errands he asks for stay direct; D-010 is unchanged.
- *Tags as code, a TypeScript type per tag.* Rejected: a schema change would be a deploy, and two schemas could not be held side by side.
- *A model call inside the Worker that reads each new block.* Rejected for now: the session is the only reasoner (AGENTS.md directive 5), and the Worker would need an API key. Held in EPIC.md.
- *Hand-run discussions in a Claude project for two weeks before building.* Proposed by the session and rejected by Danny: the readings and decisions would stay in chat, and a later schema would have nothing to be compared against.
- *"Annotation" as the name.* Rejected by Danny for "discussion".

**Reopens when.** Comparing two schemas over the same blocks needs more than anchors and decisions; or Danny wants a reader that runs without a session.

## D-012 · Recording what the planner shows from memory and what the person opens

**Decision.** The planner's log gains two event kinds, separate from the planner document and from discussions, which they never change:

- `retrieval.surfaced`: what the planner showed the person from memory, with an id, where it was shown (`search` or `review`), the query for search, and the candidates in the order shown. Search records once each time the palette is used, when it closes after something was typed or when a result is chosen; its candidates are the blocks, pages, archived weeks and tasks it listed, never its commands. The review panel records when it opens, naming the discussions it shows.
- `planner.opened`: the person opened a page, an archived week, or a result from search. An opening from search names its retrieval.

Only the person writes either one; an event of these kinds by any other actor is refused at the event schema, as decisions are (INV-PLN-015, D-011). A use is never written. It is read from later events. An opening that names a retrieval and one of its candidates is a use, and so is the person's decision or reply in a discussion the panel showed, made before the panel next opens. The measures are a pure fold over the log (`apps/planner/src/retrieval/measure.ts`), and agents read them through the MCP tool `read_retrievals`.

**Because.** Danny asked on 2026-12-10 for the primitives of this medium at scale, defined well enough that experiments can run on top of them, and approved recording these first. Five of the seven primitives were already in the log (block, anchor, comment and suggestion, decision, schema). The other two, what was shown and what was used, can't be recovered later: what search listed on a given day is gone once the screen changes. Every experiment the planner might run later (replaying a schema over past blocks, comparing two rankings) is scored against what Danny was shown and what he did next, so the record has to start before the experiments do. This is D-001 for the planner: the instrument before the feature. The event kind and its fields follow the fabric's (`retrieval.surfaced`, INV-FAB-010) and its rule that use is read from later acts and never declared.

A candidate has no rank field, as the fabric's does. Its rank is its place in the list, so a rank can't disagree with the order.

**Alternatives.**

- *Record every view, scroll and keystroke.* Rejected: most of it says nothing about what memory gave back. It would also fill the log faster than writing does. Openings are recorded; scrolling and typing are not.
- *A separate analytics store outside the log.* Rejected: it would need its own sync and its own export. The fabric could not read it as it reads the rest of the log.
- *A `used` event the planner writes when it decides something was used.* Rejected: a use is the person's later act, already in the log or written as an opening. An event that says "used" would be the planner's guess written down as fact. D-001 made the same choice for the fabric.
- *Derive what was shown later, by running search again over an old planner.* Rejected: search's ranking will change. The review panel's choice depends on the time and on what was waiting. A rerun shows what search would show now.
- *Design the experiments first.* Rejected: they need the data this records, and nothing records it yet.
- *Record each query while it is typed.* Rejected: it puts an append on the typing path of the palette for little gain. The query search closes on is recorded; the ones before it are held (EPIC.md).
- *"Offer" as the name.* Proposed in the session and dropped: the fabric already calls this a retrieval (AGENTS.md directive 12).

**Reopens when.** A measure needs a use that opening, deciding and replying don't show; or the log grows faster from retrievals than from writing.

## D-013 · Danny's answers on what the earlier versions add

**Decision.** On 2026-12-10 Danny answered the questions that reading `living-graph`, `dyerverse` and `cathedrals` raised (`apps/planner/EPIC.md`, "What the earlier versions add"):

- **The 35 types of his 2025 entity model come in, all of them** ("We can bring in the 35 types"). They go to his planner as one schema through `define_schema`, and live in its log, not in git.
- **A tag is not a node, for now** ("since that seems like something that could be added later").
- **Task lists and calendars stay.** `living-graph`'s Article VII, which leaves them out, is not followed.
- **`cathedrals` Decision 23 is dropped** ("in favor of the other two"). Its rule was that attention is never stored. The fabric (INV-FAB-010) and the planner (D-012) record what was shown and what was opened.
- **The time Danny spends with something he opened may count as his use of it**, for his own analysis ("Either is fine for me"). Nothing records it yet; it is held in the epic. The house's refusal of reading time and session length as metrics on people still holds for the site and its visitors.
- **Table and bulk views wait** ("It's not necessarily important to worry about the table views right now").

**Because.** Danny asked for the earlier versions at full volume, expecting his direction where they converge, and the choices where they disagreed with the planner or the house were his to make. The refusal of reading time was written about measuring people. Here the person measured is the one asking, for his own reading of his own use.

**Alternatives.**

- *Pick a few of the 35 types first.* He chose all of them. A schema is data, so a later one can drop any type.
- *Commit the types to the code as a second starter schema.* Not done: `dyerverse` is private, this repository is public, and `DYERVERSE.md` leaves the visibility of the lineage's documents to Danny's word.
- *Keep Decision 23.* Rejected: use can't be measured without recording what was shown.

**Reopens when.** Danny wants the types in the code; a tag needs a page of its own; or a measure needs the time spent.

## D-014 · Agents tend Danny's meaning graph on his behalf

**Decision.** On 2026-12-10, reading the first suggestions in the planner's review panel, Danny said what the planner's agents and its MCP server are for. His words, in the order he wrote them:

1. "I think the proposals need to be in more or less human readable and natural sentences, but we can tell the agent to come up with that on the fly perhaps. Right now it's harder to parse JSON proposals as an end user."
2. "Ah, I meant something more like 'It sounds like in a meta sense you are wanting to begin a morning practice, so that you can design it. Is that about right?' Or similar. That which is inherently representative of the semantic shape of what's being suggested, but made human readable by an LLM doing its best to represent the complete state in an unstilted yet robust way."
3. "Yes, but in a sense, it can't just parrot back the input, but instead move it forward in some degree, inclusive of asking for the missing field(s) of the proposed entity/entities that would best result in its being amenable to continued synthesis and transformation and transmutation into further insights. This can also query the surrounding context for ideas on how to interlink it as well as lexical similarity nearby."
4. "This is the advanced part I think only we can pull off"
5. "It's not always going to be just one entity but may be several entities that best move the meaning or the thrust forward. And those entities may only be of partial completeness. So it is imperative to have ease and dexterity in gaining queriable context mid-response/mid-workflow to best benefit the agent's understanding of the end user's share and the treatment that could be extended to it vis-a-vis various other goals and contexts aligned therein in the system."
6. "The whole idea is to create an interface for the graph to help the agent to be as advanced with maintaining it on behalf of the user as possible, inclusive of hygiene and deduplication and continuous improvement over time as a cyclic property of its tilling of the soil. The stimulation, invigoration, digesting, composting, exhuming of new meaning can be a continuous yet very grounded and embodied process, and the agent and the MCP of the app represent a federated senatorial surface for representational commitment to the user's meaning overall."
7. On seeing six suggestions with a sentence each: "I like somewhere between the second and third group of examples in that screenshot, but none of them completely hit for me 100%. I'd prefer a single robust agent interpretation than six competing ones."
8. "You're okay to propose multiple competing sentence suggestions if you like if it's complex but I'd say I'd prefer quality over quantity." And: "I'd be interested in looking into @tobilu/qmd for the local and cloud processing of the embeddings for the search as well." And: "It could be an enhancement for Claude Code cloud or desktop sessions though, right? That way it could be progressive optimization."
9. "Good, but you'd have to realize that it needs to be almost automatic. I'd say the agent should get better and better over time at predicting a likely outcome and then be able to move forward independently on high leverage and high confidence changes, only escalating when it is at a certain threshold of confidence or or sensitivity or what have you and they want to feel sure it would be right if they added it. Basically any new connections or inferences or information. If it's well-founded I would want to approve less and less of it over time based on the hit rate and the correlation with the confidence score."
10. "Also I notice that we're proposing a state here - I would say it would be great if the agent could determine interlinked entities that reference one another or each other and represent that semi-visually so it's easily understood and accepted"
11. On seeing one reading written as prose: "Hmm, this is still super clause heavy - what do you feel is the ideal strategy for rapid intake of this shape of data?" And, on the shorthand the agent proposed: "This short hand is pretty fascinating. What do you need to tell other agents to remember this and do it like masters every time without memorizing syntax?"
12. "Yes, absolutely. Let's continue to optimize for dexterity of transitions across a boundary - the laminar flow of predicting or otherwise heuristically determining what an end user would consider a consent required flow is the primary friction point to be solved for. In other words how can we make the shape of the hop in the step after this one be noticed, turned into a unit, and optimized for? This sort of packet-based process may be beneficial to chunking or otherwise parallelizing/serializing larger amounts of contribution without having processing issues."
13. On the suggestions that ended the packets work: "Fuck yeah, this is great. All of these look good on your suggestions, let's keep implementing. I'm willing to interact with it whenever, but let's set up a loop where I can do so from here and you can forward its responses in a headless way that I can send back commands via a question-with-choices rich element"
14. On the first round of that loop, which asked him about sample entries an agent had made: "Sorry this is unhelpful for me. Why are you asking? I should be the one pushing in with test data and having it be parsed"
15. On the first long text he sent to be read, which held a decision no tag fit: "If you need more entities or more fields the constant process should be an agent can propose them and add them. Great - let's add the Decision type then."
16. On answering that text's first packets from a session, where three answers took a packet and said more: "You're welcome to modify the process flow and API surface to make it easier for me to do this sort of "yes-and" feedback across many parallel distinctions. Also if there's a way you don't have to ferry around UUIDs that may be preferential for this particular format, which should be supported as a first class citizen."
17. On reading that text one paragraph per discussion: "Something that I'm aware of is that while a distinct node or paragraph may serve well as a chunking device, it may also be useful to create hierarchy or inbuilt wiki link references so that agents don't necessarily need to measure paragraphs by discussion. They are welcome to combine related paragraphs into a composite set of points that ideally are hierarchically organized so that the descendent points are made relevant by the root and its leaf nodes. This is a precursor to rewriting or continuously evolving the nodes inside the tree as having tags perhaps, upgrading them from text. Remember, the Tana model is the gold star/North Star here."
18. On how a tree reaches him: "We may not be able to send over whole trees over question and answer rich cards. I'd recommend coming up with a maximum number of points that can semantically be used for my approval and doing smaller batches that way that are more quickly parseable/approvable and which don't gate each other. You could submit in bulk and then have a deterministic engine break down the reviewable packets."
19. Answering the first tree, on where a point sits: "I would imagine that the initialized place of any given node would be where it would stay, but in theory we could e.g. move out [a branch] to its own root node depending upon ongoing importance. This is an important clarification and epistemic point for the system to handle." The branch he named is left out here, because it belongs to his private writing.
20. On that move, once the tree was whole: "Tana would typically leave a reference in place so it jumplinks visually but move the actual node location itself - can we work on that?"
21. Opening his live planner, once the text and its tree were copied there: "Awesome, I see my original text there. I was expecting to see our nested list there too since we worked so hard on approving it! I think we need to ensure that there's a maximum amount of text that shows in the weekly version perhaps - anyway we can refine this as we go but it's clear to me our design primitives don't yet fit into the UI shapes we have available to us."
22. Asked whether accepting a tree may write it into his planner as a page of nested blocks: "Yes, absolutely. I think what I pasted to you should be looked at as a standalone single input artifact that got parsed and is now being held as a source document to persist my words or words I've approved as summarizing my concerns by another agent. Could also be anything multimodal recently - that way we have a clear distinction and provenance between the nested and supertagged blocks which are the end goal and the journal entries and AI summaries and so forth". Then: "multimodal, really"

He asked for these to be kept, with the agent's reflections, as "of critical importance to our codebase's future."

**The agent's reading, for Danny to correct.**

- The planner is not a store he fills and searches. It holds his meaning, and agents tend it for him over time, in cycles: turning over what is there, letting some of it break down, bringing older writing back up next to new. Hygiene and deduplication are part of that tending. They are how raw entries become meaning, not cleanup done apart from it.
- The agents represent him. They speak for his meaning inside the system, and speak back to him about what they understood. There are many of them (a Claude Code session, a coach, later a reader on a schedule), coming in through more than one way (the screens, MCP, later WebMCP), all writing to one log. They deliberate and propose; he holds the vote. Only he decides on a suggestion or chooses a schema (INV-PLN-009), and discussions never change what he wrote (INV-PLN-011).
- A representative has to show its understanding so it can be checked. It speaks with one voice. An agent's comment is its one reading of what he wrote: what it understood, in his terms, with everything it would record. The suggestions are the parts of that reading.
- A good proposal moves the meaning forward. It asks for what would let an entity connect and grow. It looks at the rest of the graph while it thinks. One block can give several entities, each partial at first.
- Grounded and embodied means the cycle runs at the pace of his life and his answers. It never produces more than he can read. The review panel's limit of three discussions (INV-PLN-012) is that pace in code.
- The friction is at the boundary, where something an agent made asks for his consent. The step across it should be one unit, a packet, that he can take in at a glance and decide in one move: his own words marked, the parts as chips, the links drawn, the guesses set apart. Because it is a unit, each crossing can be counted. The counts say which crossings need him and which, in time, need not.

**What this commits the code to.** Every later step of the planner keeps these:

1. *Agents earn autonomy.* At first every change an agent makes to the meaning graph (a tag, a field, a link, a merge, a retirement) comes to Danny as a suggestion he accepts, declines or puts off. Each suggestion carries the agent's confidence. The planner measures how often he accepts at each confidence. As that hit rate shows an agent's confidence can be trusted, the agent applies well-founded, high-confidence changes itself, recorded as its own with a reason. He can undo any of them. Below his threshold, and for anything sensitive whatever the confidence, it still asks. The threshold and what counts as sensitive are his. His writing stays as he wrote it.
2. *Every proposal is one packet that shows its understanding and moves the meaning forward:* the parts it would record, each value tied to the words of his it came from or marked as inferred, the links between the parts and to what already exists, the agent's confidence in each part, and at most one short question (EPIC.md Phase 4, "Packets"). The planner draws the packet, the same way for the agent and for him, so the shape of the reading can be taken in at a glance. Agents return structure and do not write the reading as prose.
3. *The graph is easy for an agent to read mid-thought.* Reading tools are read-only and cheap to call many times in one pass: `find_related`, `fill_prompt`, `read_discussions`, `search`, and the reading tools the node page will add.
4. *Many agents, one record.* Each agent writes under its own name with a reason, into the one log. What any agent did can be read back.
5. *Tending is a cycle.* Hygiene, merging duplicates, returning to declined or faded suggestions, and bringing old blocks back next to new ones all arrive as the same kind of proposal, at a pace his answers set.
6. *Tending is judged by what comes back to Danny:* whether he answers, whether he opens what was shown, whether older writing comes back into use (R(t), D-012). The number of entities in the graph is not the measure.

**Because.** Danny named the purpose of the whole extension. The steps after Phase 5 (nodes, types, tables, one set of tools) serve it, and these commitments keep each of them pointed at it.

**Alternatives.**

- *Agents change the graph directly, with an undo.* Faster, but the graph would then hold the agents' reading instead of his, and he would audit their work instead of deciding.
- *A process that tends in the background without asking, from the start.* It would act before anything showed its judgment could be trusted. Autonomy comes from the measured hit rate, and grows with it.
- *Similarity by meaning, through embeddings, from the start.* Shared words come first (`src/discussion/related.ts`), to see what they miss. Danny named qmd to look into, run in the agent's session as an enhancement over `find_related`; it is held in EPIC.md Phase 4.

**Built so far (2026-12-10).** Packets: parts with quotes and a confidence, links found by name, the drawing returned to the agent and shown in the panel, parts that start ticked with one key to answer, and calibration by confidence in `read_retrievals`. A relay that carries the review into a session and his answers back, as a device of his. Schemas that only add tags, fields or prompts are in use as soon as an agent defines them; the first adds a Decision tag. Discussions have numbers, and one answer sheet answers many packets: a part can be revised with his words, a part with the name of one he has updates it, and a follow-up can bring in another paragraph. Trees: points that sit under other points, plain points with no tag, `[[Name]]` links in text, and points that gather words from several paragraphs. An agent proposes a whole tree in one call. The planner cuts it into packets of at most five points that don't wait on one another. A point stays where it was placed until he moves it. An update can move a branch to the top, and a move leaves a reference in the old place. The `{related}` prompt variable and the `find_related` tool; each suggestion's empty fields in `read_discussions`. Held in EPIC.md are a reader that runs on a schedule (the cycle itself), merge suggestions (step 4), and a way to bring back declined or faded suggestions when new writing relates to them.

**Reopens when.** The measures show the tending returns nothing to him, or an agent's applied changes are undone more often than its confidence said they would be.

**What changes with earned autonomy.** INV-PLN-009 says only the person decides. When agents apply changes themselves, an applied change becomes an event of its own kind, by the agent, which Danny can undo; it is never a decision in his name. INV-PLN-009 then reads: only the person decides on a suggestion or chooses a schema, and an agent applies a change only within the threshold he set. That amendment goes in with the code that applies changes, not before.
