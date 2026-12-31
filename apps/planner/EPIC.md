# The epic: the week, on the fabric

*Named 2026-12-08, with Danny. Downstream of [HARVEST.md](./HARVEST.md), which says where this code came from, and of the house the planner lives in: `FABRIC.md`, `CORPUS.md`, the charter in `AGENTS.md`, and `DECISIONS.md` D-007 and D-008, all at the repository's root.*

---

## The aim

In Danny's words, the leading objective is "my own self-expression and presence and reflection and ease of attending-to-something being anchored by a medium designed to receive it."

Sarah Drasner's planner already moves the way that asks for. You open the week and type. It keeps what you write without asking what kind of thing it is. What's unfinished comes back on Monday, into Notes, without being chased. That flow is the solved problem, and this epic stands on it. Underneath it goes the fabric's foundation: one append-only log per person, where every change is an event that says who made it. Around it goes Cloudflare in place of Supabase. Then, small change by small change and at the speed agents work, the planner becomes Danny's own.

The fabric stays behind the wall. Writing something down never asks for structure. Meaning, sorting and the graph come later, and only when they're asked for.

## The mission *(locked 2026-12-08)*

In Danny's words: "Let's iterate powerfully and masterfully towards the successful and bold and complete completion of the epic, stopping to celebrate functionality milestones with demonstrations. Let's make this into the app you think it could be, and let's lock that mission in for now."

So the epic runs to its end, and every milestone that works is shown working, with a bench, a screenshot or a recording, before it's called done. The agent carries the vision of what the planner could be. The names, and what to cut, stay Danny's.

1. **Nothing typed is lost.** *(shown 2026-12-08: half a thought on Monday's "+ Add", the tab closed mid-word, the tab reopened, and the thought was there; every keystroke on both paths reaches the log within the budget at five years.)* Half a thought on "+ Add", the tab closed, the tab reopened, and the thought is still there. The bench stays flat at five years.
2. **The planner wears the house.** Umber, paper, the house's serifs, in light and dark. *(shown 2026-12-08: a fresh planner opens in the House look, light and dark; Sarah's Clean and Modern stay one tap away in Settings.)* `src/house.css` lays the house's material over her layout without changing a shape: the site's palette and grain, Newsreader for headings and Literata for what's read, labels in small capitals, the day's number in italic, a warm light on today. Where her default cover photo stayed with her, the house hangs its own sky (dawn on paper by day, stars by night) with the site's figure turning once a minute. `src/house.ts` crossfades the colors over half a second when the theme or the look really changes, never on opening. Getting there brought Sarah's Sidebar and App to the house's bar first, each checked step by step in a browser against the original.
3. **Two devices, one week.** *(shown 2026-12-08: two browsers against the planner's Worker under `wrangler dev`. The second opened on the first one's week. Taken offline, it kept "Call Mom about the cello" while the first added "Walk by the water", and Settings said "offline, 26 changes kept here to send". Back online, both held all three, in step. Then ", then tea" typed on one appeared on the other as it was typed.)* Two browsers converge through a Durable Object, and edits made offline land on reconnect.
4. **The fabric reads the week.** *(shown 2026-12-09: in a browser against the Worker under `wrangler dev`, three lines typed on Monday, and "Stretch before the standup" added on Tuesday by an agent through the planner's WebMCP tool, with its reason. `to-fabric` pulled the log from the server and, again, from a file holding the same export: the two folders were identical byte for byte, and so was a third run. The week's file read as written, its frontmatter naming when it was first and last written and by whom, the agent's line marked "added by agent:webmcp". In a throwaway fabric, never Danny's own, the planner was proposed and blessed, and a `slice` over the fabric's MCP server held the week and the pages with something in them.)* A session's slice shows what Danny wrote.
5. **Made his.** The debt grammar softened, voice first-class, and the planner's functions at the house's bar. The first piece Danny chose is an MCP server, so Claude can read and edit the planner for him (see "Alongside: the MCP server").
6. **Discussions.** An agent reads a new block over MCP and opens a discussion about it, with a suggestion and a question; the discussion appears in the planner's review panel, and Danny's accept, decline or reply lands in the log as his (Phase 4).

---

## The requirement that stays

**Keystroke budget: p99 time from a keystroke to its persisted write is at most 16 ms.** Danny keeps this as a nice-to-have requirement. A surface that lags, or drops a thought, agitates the nervous system, and a medium built to receive shouldn't do either. `bench/keystroke.mjs` measures it in a real browser (`pnpm --filter @dbd/planner bench`). Any change to the write path reports its numbers, and says which machine produced them.

### Where it stands (2026-12-08, the harvest as taken)

Measured with `npm run bench` on 4 vCPU (Intel Xeon @ 2.30 GHz), headless Chromium via Playwright 1.63, Node 22. Each run is 120 keystrokes, 70 ms apart, into the built app.

| Path | Planner | Document | Keys persisted | p50 ms | p95 ms | p99 ms | max ms |
|---|---|---|---|---|---|---|---|
| Editing an item | fresh | 3 KB | 120 of 120 | 1.2 | 1.5 | 2.1 | 4.3 |
| Editing an item | a year | 473 KB | 120 of 120 | 3.2 | 4.3 | 4.7 | 4.8 |
| Editing an item | five years | 2,368 KB | 120 of 120 | 11.7 | 14.7 | 15.8 | 16.7 |
| A new item on "+ Add" | any size | — | 0 of 120 | — | — | — | — |

What the numbers say:

- **Editing an item meets the budget today, but the cost grows with everything ever written.** Each keystroke serializes and stores the whole planner. That's about 5 ms per megabyte, so five years in, p99 sits at the edge. Browser storage tops out near 5 MB, which closes the door entirely a few years after that, and photos bring it sooner.
- **A new item is held only in memory until Enter.** The day card's "+ Add" line keeps its text in component state, so a closed tab loses a thought mid-sentence. Once Enter is pressed, the line persists in 1.1 ms (fresh), 5.2 ms (a year) and 14.8 ms (five years).

Both have one cure. In an append-only log, a keystroke costs the size of the keystroke, not the size of your life.

### After the move into the house (2026-12-08, Vite 8)

The same machine and the same run, after the toolchain moved to Vite 8 and Vitest 4. Editing an item persists at p99 2.3 ms fresh, 4.8 ms at a year and 16.6 ms at five years; the Enter on "+ Add" persists in 1.4, 5.0 and 16.3 ms. The write path didn't change, so the five-year figure is the same cost landing on either side of 16 ms from run to run.

### With the log beneath (2026-12-08, Phase 1)

The same machine and the same run, with each keystroke appended to the log in IndexedDB as one event. "Persisted" is stricter now: the IndexedDB transaction has completed, not only `localStorage.setItem` returned. Editing an item persists at p99 12.1 ms fresh, 8.9 ms at a year and 8.0 ms at five years, at p50 3.1, 3.2 and 4.3 ms. Each keystroke writes about 323 bytes, whatever the planner's size: at five years it used to write the whole 2.4 MB document. The cost no longer grows with the planner; what remains is the browser's own, and varies from run to run. Then the "+ Add" line began keeping what's on it as it's typed, each keystroke a `planner.drafted` event of about 198 bytes. With that, the same run persists every key on both paths. p99 is 15.7, 12.7 and 7.2 ms editing, fresh, at a year and at five years. It is 9.2, 11.6 and 9.8 ms on "+ Add", and the Enter that enters the line takes 10.9, 9.1 and 8.9 ms. The fresh planner's p99 sits nearest the line, and it holds the least: that's the browser's variance, not the planner's size.

### With the sync (2026-12-08, Phase 2)

A different container, also 4 vCPU, headless Chromium, the same run. Every keystroke now also goes to the sync before anything waits. On this machine, with the sync on and no server to reach (the way a device works offline), editing an item persists at p99 18.2, 18.2 and 18.0 ms, fresh, at a year and at five years, and p50 sits near 10 ms. With the sync switched off, the same build measures 18.0, 18.1 and 17.7 ms. And the commit before Phase 2 (eb72094), measured on this machine in the same hour, gives 18.1, 18.5 and 18.1 ms. So the sync adds nothing the bench can see. But this machine misses the budget by about 2 ms whatever is running, and a fresh planner costs it as much as five years. That points at the machine, with the planner's own cost still flat. Over the budget is over the budget, though, so it's held below until it's measured on a machine Danny uses.

### With discussions (2026-12-10, Phase 4)

Another container, 4 vCPU (Intel Xeon at 2.30 GHz), headless Chromium, the same run. Discussions are folded separately from the document, kept in the checkpoint and passed to the planner on load and on every change from the sync. A keystroke writes the same event as before. Editing an item persists at p99 19.1, 19.1 and 19.4 ms, fresh, at a year and at five years, and 19.0, 19.1 and 18.6 ms on a second run. On "+ Add" it is 19.0, 18.8 and 19.6 ms, then 19.6, 19.0 and 19.4 ms. p50 sits near 10 ms. The commit before (c6882dd), measured on this machine in the same hour, gives 18.7, 18.0 and 18.7 ms editing and 19.1, 18.8 and 18.9 ms on "+ Add". The two builds differ by less than either varies between its own runs. This machine misses the budget by about 3 ms whatever is running, like the one before it, so the held item below still stands.

### After combined typing and snapshots (2026-12-30)

An Apple M2 laptop with Chrome, the same run, for the version before and this one. Editing an item persists at p99 19.8 ms fresh, 18.6 ms at a year and 19.7 ms at five years; before, 19.8, 27.4 and 19.7 ms. "+ Add" persists at p99 19.8 ms at five years, and 19.9 ms before. So the change costs a keystroke nothing. Neither version meets the 16 ms budget on this machine: p50 is about 10 ms and p95 about 18 ms at every size.

The shared log was measured with 100,000 simulated keystrokes, sent every two seconds. They become 5,058 shared events, 2.0 MB where each key's event was 27.4 MB. A new device is up to date in 1 ms of work and 0.03 MB received; reading every shared event takes 101 ms. At 300,000 keystrokes it is 2 ms and 0.10 MB, against 274 ms.

---

## The phases

Each phase is the smallest real version of itself, and says when it's done.

### Phase 0 — The harvest *(done 2026-12-08)*

Sarah's code was taken by receipt, it builds, her 145 tests pass, and the instrument measures where it stands. See HARVEST.md.

### Phase 0½ — Into the house *(done 2026-12-08)*

The planner left its private repository for the house, at `apps/planner`, with its history. Its toolchain moved to the house's majors, it runs in CI as its own job, and the house's lint reaches its files one by one through the ratchet. `scripts/harvest.mjs pull` takes Sarah's later work in, three ways. See the house's `DECISIONS.md` D-008.

### Phase 1 — The log beneath the week *(done 2026-12-08)*

Every change already flows through one function: the store's `update()`. There, each change becomes one event appended to a local log in IndexedDB. Events use the fabric's envelope: step, time, space, actor, what caused it, a `because` for agent events, kind and payload. The planner document becomes a projection of the log, checkpointed so loading doesn't replay forever. The "+ Add" line writes as you type, so nothing typed lives only in memory.

The event grain starts generic. Sarah's `merge.ts` already gives every block an id and a place (`flatten`, `skeleton`, `rebuild`), so one event kind can carry a block-level diff of each change, with no rewrite of the store's actions. Richer kinds, such as a note captured or a to-do done, get minted later, when something needs to read that meaning.

Typing is `author:danny`. A tool call from an assistant is `agent:<session>` and carries its `because`, as the fabric requires of every agent event. Each tool that changes the week offers the agent a `because` to fill in, and when it gives none the log says which tool acted and with what (`src/agents.ts`). A browser agent's calls through WebMCP are `agent:webmcp`. The voice assistant's calls (`geminiLive.ts`) are still written as Danny's until that file is rewritten to the house's bar, which the voice work in "Making it Danny's" brings.

The planner shares the fabric's envelope, not its store. The fabric's own projection re-reads its whole log on every call, and that costs more the longer the log gets: the house's `DECISIONS.md` D-006 measured 213 ms at 2,014 events. A planner writing one event per keystroke would pass that limit within an afternoon. So the planner's projection advances one event at a time as each is appended, and a keystroke never re-reads the log.

*Done when:* every keystroke on both paths persists; p99 is at most 16 ms at five years' size and stays flat as the planner grows; the same log always projects the same planner (a property test); and a log exported, then imported into a fresh process, projects an identical planner.

### Phase 2 — Cloudflare in place of Supabase *(done 2026-12-08; live at planner.danielbdyer.com since 2026-12-09)*

- One Worker (`worker/index.ts`, `wrangler.jsonc`), and one Durable Object per person (`worker/room.ts`). The Durable Object keeps the log in its own SQLite (`worker/sqlite.ts`) and gives each event its place, so every device folds the same log in the same order.
- Hibernating WebSockets replace Supabase Realtime. A room with no one typing costs nothing.
- Cloudflare Access, with an email one-time code, replaces magic-link accounts. The Worker checks Access's signed token itself (`worker/auth.ts`), so the planner has no sign-in of its own.
- R2 holds cover images and photos, each under the sha-256 of its bytes.

How a device takes part (`src/sync/`). The device's own log doubles as its outbox: an event in it that the shared log doesn't hold yet is pending, and goes up on every hello until the server sends it back in its place. What the server sends is kept beside the device's log, so a device opened offline shows the planner as it last heard it, with what it wrote since laid on top (`replica.ts`, `client.ts`). Lists change by insert, move and remove, each naming one item and the one it follows, so two devices adding to the same day both keep what they added. A device that has never shared, meeting a planner that already exists, takes it, and keeps what it wrote alone in its own log, unsent. The keys a device holds for other services (Anthropic, Unsplash, Gemini) stay on that device and never enter the shared log (`secrets.ts`). Events too big for one message travel as pieces (`protocol.ts`). Writing never waits: an event is handed to the sync before anything is awaited, and the server's changes are laid under it.

`sync.ts`, `supabase.ts`, the account screens and the sign-in handoff are gone, and with them the last-write merge of whole documents and the backups it needed: the log is the backup now. Settings says, in one line, how the planner is kept.

How it's deployed. Cloudflare's Workers Builds builds the `planner` Worker from `main` of this repository and deploys it on every merge (build `pnpm --filter @dbd/planner build`, deploy `pnpm --filter @dbd/planner exec wrangler deploy`). The deploy attaches planner.danielbdyer.com itself (`wrangler.jsonc`), with no `workers.dev` address or preview URLs, so Cloudflare Access is the only way in. Access's application "planner" uses Danny's reusable "Just Me" policy and his Cloudflare sign-in, for 30 days at a time; its team host and audience tag are in `wrangler.jsonc`, and the Worker checks both on every request it serves past the door. Images go to the R2 bucket `planner-images`. The pnpm the build uses is `package.json`'s `packageManager`. Locally, `pnpm --filter @dbd/planner worker:dev` runs the whole thing with `.dev.vars` (from `.dev.vars.example`) naming the person. `DEV_TENANT` is never set in production.

A device never passes over an event *(2026-12-30)*. It applies only the event after the last one it holds. If an event did not arrive, the device asks for it once more. If it still can't read the next event, as when a page opened before a deploy meets a new kind, it stops syncing, keeps what is written on it, and asks for a refresh. Before this, such a page dropped the whole message and went on from a later event. A device that stored a planner with an event missing goes back to before the gap when it next connects, and receives the rest again.

The shared log grows with what is written, not with each key *(2026-12-30)*. Every keystroke is still its own event in the device's log. Before sharing, the device waits up to two seconds while the person types, and combines a run in one place into its last event, which names the steps it covers. Typing that is waiting is sent when the page is hidden, and on the next connection if the page closed first. Only text set in the same place combines, so a tick, a move or an agent's change is always shared as its own event.

The server keeps a snapshot every 1,000 events (`worker/snapshots.ts`). A device 1,000 or more events behind it receives the snapshot and the events after it, and the server starts from the snapshot when it wakes. Every event stays in the shared log. When a projection's shape or the way events apply changes, raise `SNAPSHOT_VERSION`, and the server computes its snapshot again.

*Done when:* two devices converge whatever the interleaving (a property test: `src/sync/replica.test.ts`, three devices, 400 random schedules of edits, outages and partial deliveries), edits made offline land on reconnect (`src/sync/client.test.ts` and the two-browser demonstration), and no Supabase dependency remains.

### Phase 3 — The fabric reads the planner *(done 2026-12-09; reading Danny's own waits on his blessing)*

The fabric gains a `planner` source (`DECISIONS.md` D-009), so a session's `slice` and `recall` can see what Danny wrote. The fabric reads; it never asks Danny for structure.

- **The planner renders itself.** `src/fabric/` turns the log into markdown: one file per week and one per page that holds something, the text as Danny wrote it (`text.ts` carries his bold, italics and links across), under the day or the entry it sits in, with frontmatter saying when it was first and last written and who wrote in it (`provenance.ts`, one pass over the log). A line an agent added says so. A picture carries its caption, never its bytes. It reads the document through its own forgiving schema (`document.ts`), so a planner saved years ago still renders. It's pure, and tested, a property among the tests: the same log, the same folder, and no line lost.
- **The log comes from the Durable Object.** The Worker answers `GET /export`, behind Access, with the shared log alone (`src/fabric/export.ts`): the folder is always made from what was written, never from a snapshot. Keys are stripped on the way out, as the sync strips them. `to-fabric` also reads the same export from a file. Nothing about the fabric shows in the planner: a "Download the log, for the fabric to read" line in Settings was tried and taken out. It put the plumbing in the room he writes in, and it was built around an in-between state (Cloudflare not set up yet), which the epic doesn't do.
- **One command brings it in.** `pnpm --filter @dbd/planner to-fabric <address or file> [folder]` writes the folder to `fabric/.memory/planner/`, ignored by git and made anew, whole, each time; it refuses to replace a folder holding anything it didn't make. From the server it presents Danny's own Access token: `CF_ACCESS_TOKEN`, or what `cloudflared access token` gives once `cloudflared access login <address>` has been run. Access needs nothing new.
- **The fabric reads the folder** like its other sources (`packages/fabric/src/node/sources.ts`, `readPlanner`): proposed, blessed by Danny, then part of every `slice` of his space, and indexed by qmd where qmd is installed, under the same ids.

For Danny, once: `pnpm fabric propose source planner fabric/.memory/planner`, then `pnpm fabric bless source/planner/planner`. Then, whenever he wants the fabric to see the week, `pnpm --filter @dbd/planner to-fabric <the planner's address>`.

*Done when:* a session's `slice` of Danny's space, with the planner blessed, shows the week he wrote, with when he wrote it and which lines an agent added; and the folder is rebuilt identically from the same log.

### Alongside: the MCP server *(built 2026-12-09)*

Claude clients (chat, projects, Claude Code) connect to `https://planner.danielbdyer.com/mcp` and can read and edit the planner (`DECISIONS.md` D-010). Scope, per Danny: anything reading, authoring or editing.

- **Tools.** Reading: `read_planner`, `read_page`, `read_week`, `search`. Blocks: `add_blocks`, `update_block`, `move_block`, `remove_block`. Pages: `add_goal`, `add_page`, `rename_page`, `set_intention`. Every write takes a `reason`.
- **Edits are events.** `PlannerRoom.edit` applies the edit to the current projection, diffs it into ops and appends one `planner.changed` event by `agent:claude`. Connected devices receive it immediately.
- **Pure core.** `src/agent/blocks.ts`, `read.ts`, `edits.ts`, `model.ts`, at the house's bar, with tests.
- **Auth.** OAuth 2.1 in the Worker (`@cloudflare/workers-oauth-provider`), KV `OAUTH_KV`, consent at `/authorize` behind Access. A second Access application bypasses Access for `/mcp`, `/oauth/*` and `/.well-known/*`.
- **Checked by** `src/agent/edits.test.ts` and `worker/mcp.e2e.mjs`. The e2e runs the OAuth flow against `wrangler dev` and makes MCP calls, and a connected device receives the edits as `agent:claude`.

To connect: in Claude, Settings → Connectors → Add custom connector, URL `https://planner.danielbdyer.com/mcp`. In Claude Code: `claude mcp add --transport http planner https://planner.danielbdyer.com/mcp`, then `/mcp` to sign in.

*Next, held:* the instructions rendered from a live schema once the planner has typed blocks (Tana-style supertags), so an agent can discover them. Danny's direction is a Workflowy–Tana–badumching hybrid that agents can operate remotely.

### Phase 4 — Discussions *(started 2026-12-10)*

Danny's direction, in his words: drop anything in, or have agents forward it, and have agents "decompose meaning" and ask follow-up questions, with Danny "the keeper of the notes as a final arbitration point." The entity model "should shift under me," and variants of it can be compared. And how to get there: "the progression of close-enough scaffolding can be how we iterate forward and refine," with machinery that exists "in a completely orthogonal way from the lens and schema." The first slice builds that machinery and starts it with a rough schema. See `DECISIONS.md` D-011.

Three things are kept apart in the log:

- **What Danny writes.** Blocks, as before. A discussion never changes them (INV-PLN-011). Since "Sources and the outline", his own act of placing a tree he accepted writes it into the document.
- **What an agent thinks it means.** A discussion about one or more blocks, holding comments. An agent's comment can carry suggestions: one tag from the schema, with values for its fields, for one block.
- **What Danny decides.** Accepted, declined or later, on each suggestion. Or he replies with a comment.

**The schema is data.** A schema is a set of tags, each with fields, and a set of prompts. It's an event in the log, with an id and the schema it came from, so it can change and branch without a migration. The code that checks, folds and shows discussions never names a tag, and a property test generates schemas to check that it holds for any of them (INV-PLN-010). The starter schema, `v0`, is in `src/discussion/starter.ts`: person, thread, question and noticing. It's rough on purpose, and its names are Danny's to change. An agent can define another with `define_schema`. One that only adds tags, fields or prompts to the schema in use is used at once. Any other is used once Danny chooses it ("The schema grows", below).

**Prompts are templates.** Their variables are filled from what's around a block: the block, where it sits, its child blocks, the week's intention, the current week, the schema's tags, and Danny's recent decisions. The list of variables is fixed in code, and a schema whose prompts use another is refused. An agent fills a prompt with `fill_prompt` and does the thinking itself (AGENTS.md directive 5).

**Discussions point at block ids, not at tags.** Two schemas that read the same block point at the same id, so they can be compared.

**The review panel.** Opened from the sidebar, it shows at most three discussions waiting on Danny, oldest first, and then says there's nothing more for now. It never shows a count of what's waiting. A discussion that has waited fourteen days without an answer fades: it isn't shown again unless something new is said in it. A suggestion put off with "later" comes back after three days (INV-PLN-012).

**Who does the reading.** The core in `src/discussion/` is pure: given the document, the discussions and a request, it returns one checked event, or the view an agent reads. Where the thinking happens and where the log lives are adapters around it. Danny's direction, 2026-12-10: "inference in Claude Code, and pushing out the results," for what will be "predominately a closed loop system," with "adapters to make this pluggable based upon available infra." The first adapter is a Claude Code session, or any Claude client, over the MCP server, following the `discussing` skill (`.claude/skills/discussing/`). An agent can sign what it writes with its own name (`agent:<name>`), so several can take part in one discussion and stay apart. The log lives in the Durable Object and on each device, as before.

**Plain comments.** The planner refuses an agent's comment that uses an em dash or one of a few other phrasings the house avoids. The error asks the agent to write it plainly and send it again (`src/agent/prose.ts`, AGENTS.md directive 19, INV-PLN-013). Danny's own replies are never checked.

**Suggestions read as sentences** *(2026-12-10)*. Danny, on seeing the first suggestions in the panel: "the proposals need to be in more or less human readable and natural sentences, but we can tell the agent to come up with that on the fly," since "right now it's harder to parse JSON proposals as an end user." Seeing the first sentences, which read as labels ("A morning practice you want to try, as a practice to design."), he said what he meant: something like "It sounds like in a meta sense you are wanting to begin a morning practice, so that you can design it. Is that about right?", a sentence "inherently representative of the semantic shape of what's being suggested, but made human readable by an LLM doing its best to represent the complete state in an unstilted yet robust way." So each suggestion an agent writes carries its reading of the block said back to him, in one or two plain sentences: what the tag means in his terms rather than its name, every value it would save, and a short check such as "Is that about right?", which Accept answers. He decides from it, so it adds nothing the block and the values do not hold. The panel shows the sentence first. Under it, in a quiet line, are the tag and the values that will be saved, with field names written as words and dates as days, so what Danny reads and what he accepts stay side by side. The planner refuses a suggestion with no sentence, and checks the sentence as it checks a comment (INV-PLN-013). Suggestions written before this have no sentence; the panel shows their values in the same readable form.

**Suggestions move it forward** *(2026-12-10)*. Then Danny: a sentence "can't just parrot back the input, but instead move it forward in some degree, inclusive of asking for the missing field(s) of the proposed entity/entities that would best result in its being amenable to continued synthesis and transformation and transmutation into further insights. This can also query the surrounding context for ideas on how to interlink it as well as lexical similarity nearby." So the sentence does three things. It says back what the agent understood. It asks for the one empty field that would most help the entity connect to the rest and lead to later insight, often a field that holds names. When something nearby fits, it names the link and puts the linked thing's name in a field that holds names. The planner gives the agent what one block can't show it. The `{related}` prompt variable lists other blocks, and suggestions Danny accepted, that share words with the block; a word counts for more the fewer texts hold it. The list stops at eight (`src/discussion/related.ts`). `read_discussions` lists each suggestion's fields with no value yet. And: "It's not always going to be just one entity but may be several entities that best move the meaning or the thrust forward. And those entities may only be of partial completeness. So it is imperative to have ease and dexterity in gaining queriable context mid-response/mid-workflow to best benefit the agent's understanding of the end user's share and the treatment that could be extended to it vis-a-vis various other goals and contexts aligned therein in the system." So an agent suggests every entity that carries the block further, and a suggestion may leave fields empty when the block doesn't say. The read-only tool `find_related` takes a block id, any text, or both, and returns the same ranked list as `{related}`, goals included; an agent calls it as often as it needs while it writes, such as with a suggestion's values, to see what the entity could link to. The agent does the synthesis in its own session. A question in the sentence takes the place of the check. Accept still records the values as they are, and Danny's answer comes as a reply. The starter schema's `suggest` prompt gains `{related}` and these instructions; no schema has been live yet, so `v0` changes in place this once.

Three things are held here. A reply that fills an empty field comes back today as a new suggestion carrying every value. Reading the two as one entity waits for nodes and merging (step 4 of "Nodes, and every way in"). How many questions one card may ask is Danny's to set; today it is at most one in the comment and one in each suggestion's sentence. The comment can be empty when the suggestions ask. Similarity by meaning, beyond shared words, is held below, with qmd.

**One reading per comment** *(2026-12-10)*. Seeing six suggestions with a sentence each (a label, a reading said back, and a reading that moved forward, two of each), Danny said: "I like somewhere between the second and third group of examples in that screenshot, but none of them completely hit for me 100%. I'd prefer a single robust agent interpretation than six competing ones." So the interpretation moves from each suggestion up to the comment. An agent's comment that carries suggestions is its one reading of the block, written to Danny: what it understood, each entity it would record and what that entity holds, any link it found, and at most one question, for the empty field that would most help the reading connect. The suggestions are the parts of that reading. Each still shows its tag and values in the readable line, with its own Accept and Decline, so Danny can take the reading in part. The planner refuses a comment that carries suggestions with no text. The sentence on each suggestion, described above, is gone; nothing was live yet. Then: "You're okay to propose multiple competing sentence suggestions if you like if it's complex but I'd say I'd prefer quality over quantity." So one reading is the rule. When a block could mean clearly different things, an agent may add a second reading as its own comment, with its own suggestions, saying how it differs. How many readings are too many, and whether one Accept should take a whole reading, are Danny's to say. An example, for the block "Read the chapter on rituals as design. Want to try a morning practice.": "It sounds like this chapter on rituals as design has you wanting to start a morning practice. I'd keep the book as a resource with that idea as its takeaway, and the practice as something to design from it, linked to the jaw tension you've noticed before morning meetings. Which book is it?"

**Similarity by meaning: qmd** *(held, 2026-12-10)*. Danny: "I'd be interested in looking into @tobilu/qmd for the local and cloud processing of the embeddings for the search as well." Read from its npm README on 2026-12-10 (version 2.9.0, MIT): qmd indexes Markdown files in collections and searches them by words (BM25), by embeddings stored in SQLite (`sqlite-vec`), and with a small model that re-ranks the results. It runs as a command, as a Node library (`createStore`), or as an MCP server over stdio or HTTP. Its default models run on the machine through `node-llama-cpp`: an embedding model of about 300 MB, a re-ranker of about 640 MB and a query-expansion model of about 1.1 GB. Embeddings can go to an OpenAI-compatible endpoint instead. Then Danny: "It could be an enhancement for Claude Code cloud or desktop sessions though, right? That way it could be progressive optimization." What that means here:

- *qmd runs in the agent's session, not in the planner.* On Danny's desktop it runs with its local models. In a cloud session the environment's setup script installs it, or it sends embeddings to a hosted endpoint. Either way the embeddings are computed in the session, where the reasoning already happens, so the Worker stays free of model calls and D-010 and D-011 hold.
- *Progressive.* `find_related` is the floor every session has: the planner's own answer by shared words. A session with qmd adds similarity by meaning. The skill would tell it to use both. Nothing in the planner depends on qmd being there.
- *What the planner would add.* A read-only way for a session to take the planner's blocks and accepted suggestions as Markdown documents, one per block or suggestion, each named by its id, for qmd to index in the session's own folder. Nothing of Danny's goes into git.
- *Why not in the Worker.* qmd needs native modules (`better-sqlite3`, `node-llama-cpp`) and a file system, which a Worker doesn't have, and its HTTP endpoints have no authentication of their own.
- *A first step.* In one session, index a planner's text with qmd and compare what it finds with `find_related` for the same blocks, before any of it is built in.

**Earned autonomy** *(planned, 2026-12-10, D-014)*. Danny: "it needs to be almost automatic. … the agent should get better and better over time at predicting a likely outcome and then be able to move forward independently on high leverage and high confidence changes, only escalating when it is at a certain threshold of confidence or or sensitivity … If it's well-founded I would want to approve less and less of it over time based on the hit rate and the correlation with the confidence score." This brings back what was left out earlier, accepting a suggestion on its own above a confidence (`cathedrals` `PRAXIS-ENGINE.md:874`, `NORTH_STAR.md:472`), with the autonomy earned from measurement. In order:

1. **A confidence on each suggestion**, from the agent: how likely it thinks Danny is to accept it (`living-graph` `bootstrap.md:1320-1350`; `cathedrals` `pending.ts:15-29`). *Built with packets, below.*
2. **Calibration.** `read_retrievals` reports, for each band of confidence, how many suggestions he accepted, declined or put off, and whether higher confidence goes with more accepted. Nothing is applied until this has enough decisions behind it. *Built with packets, below.*
3. **A threshold and what is sensitive**, set by Danny in the planner. The planner proposes a threshold where the hit rate at or above it is high, and he chooses. Some kinds of change always ask, such as anything about another person.
4. **Applied changes.** Above the threshold an agent applies the change itself, as an event of its own kind with its reason and confidence. The panel lists what was applied since he last looked, each with Undo. An undo counts against the hit rate. INV-PLN-009 is amended in this step (D-014).

**Links between the parts** *(2026-12-10; built with packets, below)*. Danny: "it would be great if the agent could determine interlinked entities that reference one another or each other and represent that semi-visually so it's easily understood and accepted." When a value in one suggestion names another suggestion in the same reading, or something he accepted before, the card shows the link under the suggestions: each entity as a small labeled chip, with an arrow named for the field, such as *Practice instance → practice ref → Morning practice ✓*. A pure function finds the links by matching names in the fields that hold names. Real links between nodes wait for step 4 below; this shows the shape of a reading before then.

**Packets** *(2026-12-10, D-014)*. Seeing one reading written as prose in the panel, Danny said: "this is still super clause heavy - what do you feel is the ideal strategy for rapid intake of this shape of data?" The answer was to draw the reading instead of writing it. His own words are marked where each part came from. Each part is a chip with its values. Links are drawn between the chips. Guesses are set apart from what he wrote. One key accepts all of it, with at most a short question above. He asked what agents need to be told "to remember this and do it like masters every time without memorizing syntax?" The answer: agents return structure. The planner draws it. Then: "Let's continue to optimize for dexterity of transitions across a boundary - the laminar flow of predicting or otherwise heuristically determining what an end user would consider a consent required flow is the primary friction point to be solved for. In other words how can we make the shape of the hop in the step after this one be noticed, turned into a unit, and optimized for? This sort of packet-based process may be beneficial to chunking or otherwise parallelizing/serializing larger amounts of contribution without having processing issues."

So what crosses from an agent to Danny is one unit, a **packet**. A packet is a comment with suggestions. "Packet" is his word; whether it stays is his to say.

- *What a packet holds.* At most five parts; it was eight until trees, below. A part is a suggestion: one tag with values, or words with no tag, for one of the discussion's blocks. Each value can carry its quote, the words of the block it came from. A value with no quote is inferred. Each part carries the agent's confidence, from 0 to 1, that Danny will accept it. The comment's text is one short question of at most twelve words, or nothing. The drawing takes the place of the prose reading described under "One reading per comment" above.
- *What the planner checks.* It refuses a quote whose words are neither in the block nor in what Danny wrote in the discussion (INV-PLN-018), a quote for a field with no value, a part with no confidence, a sixth part, and text that is more than one short question (INV-PLN-013). Each error tells the agent what to change.
- *What the planner draws.* `src/discussion/packet.ts` draws a packet from its blocks and parts, the same way for the agent and for Danny. The block's words are marked with the number of each part that quotes them. Each part is a chip: its number, its tag, its name and its values, with inferred values set apart (dotted in the panel, "(inferred)" in text). A part's name is the value of its first text field whose name ends in name, text or title, such as `name` or `Title`. A link is a text value that is the name of another part, of a suggestion Danny accepted, or of a goal. Values separated by commas are read as several names. A link is shown on its value: an arrow and a number for another part, such as *Notes: Loose jaw → 2*, or ✓ for something already in his planner, such as *Practice ref: Morning practice ✓*. A part whose tag and name match a suggestion he accepted is marked as one he has, so a duplicate shows before he takes it.
- *Where it is drawn.* `open_discussion` and `add_comment` return the drawing as text, so the agent sees what Danny will see and can send a better packet next time. `read_discussions` shows each packet the same way, with each part's id, its decision and its fields with no value yet. The review panel shows it as a card: the marked block, the chips with their links, the question, and Accept all (shift-A) under each part's own Accept, Decline and Later.
- *How the hop is measured.* Each decision is recorded with its time, as before. `read_retrievals` now also reports, for each band of confidence, how many parts Danny accepted, declined or put off. It reports the same for parts with every value quoted and for parts with an inferred value. It counts the packets he took whole, took in part and declined whole. These are what the planner needs to predict which hops need him: low confidence, inferred values, and later the sensitive kinds he names. Steps 3 and 4 of earned autonomy, above, wait on these numbers.
- *Chunking and parallel work.* A packet is bounded and decided on its own. Many agents can write packets at once: the log puts them in order, and each is checked against the planner as it stands when it arrives. A long capture becomes several packets, each quoting its own part of the block. Packets about different blocks never wait on one another.
- *What agents are told.* Five rules, in the MCP server's instructions and the `discussing` skill: quote his words for each value you can; link a part by putting the other thing's name in a text field; leave a guess unquoted; ask one short question or none; give your confidence. The tool's input shape, the checks and the drawing it returns carry the rest, so no agent has to learn a syntax. The starter schema's `suggest` prompt says the same. No schema is live yet, so `v0` changes in place again.

Held: whether a packet's question may run longer, how many parts are too many, and undoing a whole packet with one key. An Accept all across the panel's three cards waits until Danny has used the one on each card.

**Parts start ticked** *(2026-12-10)*. Danny, on the suggestions that ended the packets work: "All of these look good on your suggestions, let's keep implementing." So the name packet, eight parts and twelve words stay. In the panel, every open part of a packet starts ticked. He unticks what's wrong, and one key, shift-A, answers the packet: the ticked parts are accepted and the unticked ones declined. A number key ticks or unticks that part. Later, the key l, puts every open part off. The Accept, Decline and Later buttons on each part are gone. `src/discussion/answer.ts` turns an answer into decisions, the same way for the panel and for the relay below.

**Reviewing from a session** *(2026-12-10)*. Then: "let's set up a loop where I can do so from here and you can forward its responses in a headless way that I can send back commands via a question-with-choices rich element." So a session can show Danny his review and carry his answers back. `scripts/relay.ts` connects to the planner as a device of his named `relay`. It reads the review queue, the same discussions the panel would show, with each packet drawn as text. It writes what he answers: a packet taken with any parts dropped, a packet put off, a reply, or a new block he dictates. The session asks him with a question that offers choices, one question for each discussion, and runs the relay with his answer. Only his answer becomes a decision, a reply or a block. The session adds nothing of its own. The log names `relay` as the device each event came from. INV-PLN-009 holds, since the decision is his, written by a device of his. At first the relay ran against a planner the session started itself, with sample writing. It reaches his own planner through a door of its own, below.

The loop starts from what Danny writes. The first round asked him about sample entries an agent had made while building, and he answered: "Sorry this is unhelpful for me. Why are you asking? I should be the one pushing in with test data and having it be parsed". So the session writes his text in as his own blocks first, one per paragraph, then reads it as the agent, then brings back packets.

**The schema grows** *(2026-12-10)*. The first text Danny sent to be read held a decision, and no tag in his schema fit it. He said: "If you need more entities or more fields the constant process should be an agent can propose them and add them. Great - let's add the Decision type then." So a schema that only adds is in use from the moment an agent defines it. It names the schema in use as its parent. It keeps each of that schema's tags, fields and prompts as they were, and adds at least one. A schema that renames, removes or changes anything still waits for Danny's choice in the panel. `src/discussion/growth.ts` tells the two apart, and `define_schema` tells the agent which it was. The first addition is a Decision tag: the question, the options, where he leans, what weighs on it, when he will look again, and its status. Held: showing in the panel what an agent added, and a proposal made before an addition, which stops showing and is made again on top of it.

**Answering many at once** *(2026-12-10)*. In the first review from a session, three of Danny's answers took a packet and said more: "Day of accident was on Nov 26", and on the loop, "I would modify 5 to make it more precise but accept all 8", with his own wording. Each took another round, and every command carried two ids. He said: "You're welcome to modify the process flow and API surface to make it easier for me to do this sort of "yes-and" feedback across many parallel distinctions. Also if there's a way you don't have to ferry around UUIDs that may be preferential for this particular format, which should be supported as a first class citizen." So:

- *Numbers.* Each discussion has a number: its place in the order discussions were opened. It never changes (INV-PLN-020). A packet is numbered within its discussion. 7.2 is the second packet of discussion 7, and 7.2.5 is its fifth part. The relay and the MCP tools take a number wherever they took an id, and `read_discussions` and the relay show the numbers. The panel doesn't show them yet; that is held.
- *An answer sheet.* The relay's `answer` reads one answer a line and writes them all at once: `7.2 all`, `7.2 all but 1 3`, `7.2 later`, `7.2.5 revise` with his words, and `7 say` with a reply. A session turns his answers to several questions into one sheet.
- *Revise.* A fourth decision, beside accepted, declined and later. The part is close but not his. The decision carries what he means. A sheet writes its revisions first, so taking the same packet leaves a revised part as revised. An agent answers a revision with a new packet. The panel shows a revised part with his words. Revising from the panel is held.
- *Quoting him.* A quote can come from the block, or from anything he wrote in the discussion: a reply or a revision. A value from his reply is then shown as his, not as inferred (INV-PLN-018).
- *Updates.* A part with the same tag and name as one he accepted is an update to it. Accepting it changes what he has. Each value the update gives replaces the old one. The rest stay. The card says "updates what you have" where it said "you have this". Renaming what he has is held.
- *Another paragraph.* A follow-up can cite a block of his that its discussion wasn't about yet. The block joins the discussion. The card shows it. Before, the planner refused, so an agent cited the wrong paragraph and marked his words as inferred. The refusal kept every paragraph a part rests on in front of him; bringing the block in keeps that without the cost. A block that isn't in the planner is still refused.
- *Names with commas.* A value that names several things splits at semicolons when it has any, so a name like "The worst case might happen, so I have to stay on guard" can be linked. Otherwise it splits at commas, as before.
- *A whole text.* `relay write <day> -` reads a text from its input and writes each paragraph as a block, in one event.

**Trees** *(2026-12-10)*. Reading his return-to-work text one paragraph at a time, Danny said: "Something that I'm aware of is that while a distinct node or paragraph may serve well as a chunking device, it may also be useful to create hierarchy or inbuilt wiki link references so that agents don't necessarily need to measure paragraphs by discussion. They are welcome to combine related paragraphs into a composite set of points that ideally are hierarchically organized so that the descendent points are made relevant by the root and its leaf nodes. This is a precursor to rewriting or continuously evolving the nodes inside the tree as having tags perhaps, upgrading them from text. Remember, the Tana model is the gold star/North Star here." Shown one discussion redrawn as a tree, he chose to make one tree of the whole text, with what he had accepted folded in. Then: "We may not be able to send over whole trees over question and answer rich cards. I'd recommend coming up with a maximum number of points that can semantically be used for my approval and doing smaller batches that way that are more quickly parseable/approvable and which don't gate each other. You could submit in bulk and then have a deterministic engine break down the reviewable packets." So:

- *Points.* A part is also called a point. A point can have a parent: the name of the point it sits under. The parent can be in the same packet, in an earlier packet of the discussion, or something Danny has. The planner refuses a parent it can't find, and a point that sits under itself.
- *Plain points.* A point can have no tag. It is then words alone, in one value, `text`, as most nodes in Tana are. A part with a tag and the same name as a plain point Danny has is an update that gives it the tag.
- *Links in text.* `[[Name]]` in any text value links to the point, accepted suggestion or goal with that name, as in Tana. A value without brackets still links when the whole value, or each name in it, is a name.
- *Points from several paragraphs.* A quote can come from any of the discussion's blocks, not only the one its part is for, so one point can gather words from several paragraphs (INV-PLN-018).
- *A tree in one call.* `propose_tree` takes a whole tree as a list of points, each naming its parent. A point whose parent is another point of the list sits under it. Any other point is a top point. If it names a parent, that is something Danny has, so a tree can grow under what he has. An agent gives each point's words as quotes and needn't give block ids. The planner finds the paragraph that holds a point's first quote. It refuses a quote found in more than one paragraph, and asks for more of the words or for the block. A point with no quote takes its parent's paragraph.
- *Packets of five.* The planner cuts the tree into packets of at most five points, by one rule (`src/discussion/tree.ts`, INV-PLN-021). It goes through the tree from the top, parents before their children. A branch of five points or fewer stays in one packet, with the branches before it when there is room. A larger branch starts a new packet with its top point. Its own branches are cut the same way. Five because about four things can be held in mind at once, so five numbered lines can be taken in at one look and answered "all" or "all but 3". Every packet now holds at most five parts, not only a tree's.
- *No packet waits on another.* Danny can answer the packets in any order. A point whose parent he declined, or hasn't answered yet, sits under the nearest point above it that he has. A point with none is the top of a tree.
- *Updates move points.* A point with the name of one he has updates it, as before. Its parent is one of the things an update can change, so accepting the update moves the point. That is how what he accepted before folds into a tree without being written twice.
- *A point stays where it was placed.* Answering the first tree, Danny: "I would imagine that the initialized place of any given node would be where it would stay." A point he has keeps its parent until he accepts an update that gives it another. A later tree doesn't move it, and neither does a parent he declines. A point whose parent he doesn't have is shown under the nearest point above it that he has, while its own parent stays as it was.
- *A branch can move to the top.* He went on: "but in theory we could e.g. move out [a branch] to its own root node depending upon ongoing importance. This is an important clarification and epistemic point for the system to handle." An update whose parent is `null` makes the point a top point, the root of a tree of its own, and the points under it go with it. An agent proposes the move when a branch has grown in importance. He decides, as with any update.
- *A move leaves a reference.* Danny, on that move: "Tana would typically leave a reference in place so it jumplinks visually but move the actual node location itself." A point lives in one place. Accepting a move takes it there, and a reference stays where it was: `read_trees` and the relay's `trees` show it as ↗ with where the point lives now. A move to a place that holds a reference to the point takes that reference away, and leaves one where the point moved from. The reference can't be followed by a click until the planner draws trees in its screens (the node page, step 2 below). Held: taking a reference away by hand, placing one without a move, and a move with no reference left behind.
- *Where a tree lands.* Asked where an accepted tree should land, Danny hasn't chosen yet, so the recommendation stands: a page for each tree, named for its top point. A tree is a point he has with points under it, and every point under those. `read_trees` and the relay's `trees` show each page as an outline, with each point's tag and values. In the planner's screens, a tree waits for the node page (step 2 below), where a page of points can be opened and edited.

Held: a question on a tree's packets, the order of points under one parent (today, the order he accepted them), and a tree drawn whole in the panel rather than packet by packet.

**The relay reaches his planner** *(2026-12-10)*. His return-to-work text had been read into one tree on a planner the session ran. He wanted it on his own planner, and a lasting way for sessions to write there. Offered three ways in, he chose an HTTPS door with a token, and asked that it be set up in his Cloudflare account for him. So:

- *A door.* `POST /sync` takes a list of the messages a device sends on its socket, `hello` and `append`, and answers with the list the server would send back. It answers them as a socket that opens, sends them in order and closes, so an append is taken only after a hello. What it shares also goes to his connected devices, as from any device. A session's network can't hold a socket open, so the relay uses the door. A request from another site is refused, as a socket from one is.
- *A service token.* Danny issues a service token in Cloudflare Access, and a policy on the planner's Access application lets it in. The relay sends the token's client id, which opens nothing alone. The session's network adds the token's secret to the relay's requests, so the session never holds it. A service token carries no email. The Worker reads a secret, `SERVICE_TOKEN_TENANTS`, that pairs each token's client id with the person it writes for. Only the door takes a token. The page, the socket, the export, the images and MCP still ask for him.
- *What the door trusts.* It checks an event's shape, as the socket does, and takes its actor as written. The relay writes only what he answered in the session, so a decision it writes is his (INV-PLN-009). A token can be taken back in Cloudflare Access at any time.

Held: answering with a token that can write nothing else, and a token for each session.

**Sources and the outline** *(2026-12-10)*. Opening his live planner after the copy, Danny said: "I see my original text there. I was expecting to see our nested list there too since we worked so hard on approving it! I think we need to ensure that there's a maximum amount of text that shows in the weekly version perhaps - anyway we can refine this as we go but it's clear to me our design primitives don't yet fit into the UI shapes we have available to us." The tree he approved lived only in the discussions, which `read_trees` and the relay show as text. Nothing in his screens drew it, because nothing a discussion holds could reach the document (INV-PLN-011). Asked whether accepting a tree may write it into his planner as a page of nested blocks he can edit: "Yes, absolutely. I think what I pasted to you should be looked at as a standalone single input artifact that got parsed and is now being held as a source document to persist my words or words I've approved as summarizing my concerns by another agent. Could also be anything multimodal recently - that way we have a clear distinction and provenance between the nested and supertagged blocks which are the end goal and the journal entries and AI summaries and so forth". Then: "multimodal, really". So:

- *Sources.* A source is one thing given to the planner whole: a text he pasted, a journal entry, a summary an agent wrote that he approved, a photo, a recording, a file. The planner keeps it as it came, as a page of kind `source`. It shows a source, and neither he nor an agent edits it there. A source says what it is, when it came, and who it came from. Its parts are blocks, so a discussion reads and quotes a source as it reads any block. An original that isn't text is kept in R2 by its hash, as images are now. What an agent reads from it, such as a transcript or a description, is kept with it, in the same source.
- *The outline.* The end goal is the outline: blocks nested under blocks, each able to carry a tag and its values, as a supertagged node does in Tana. It is the planner's own block list, which already nests, folds and indents.
- *Placing a tree.* Meaning moves from sources into the outline through his decisions. Placing a tree is his act. It writes the tree as a page of nested blocks named for its top point. Each point he accepted becomes a block, with its tag, its values, and where it came from: its discussion and the source blocks its words were quoted from. A reference becomes a line that opens the page where its point lives. From then on he edits that page as he edits any outline. Placing again adds what he has accepted since, under the blocks it belongs under. It never removes a block or writes over his edits.
- *What changes the document.* A discussion never changes the document. Only his own act does, such as placing a tree he accepted or taking in a source. Agents still only propose (INV-PLN-011).
- *A day holds a line.* A source that comes in on a day shows in that day as one line that opens it, so the week stays a week. This follows the direction agreed for nodes: "a line on the daily page that is also a page." How much text a day shows of any block is held, to refine as he uses it.

The order, smallest first:

1. Sources, for text: the page kind, its read-only page, and `relay write` taking in a text as a source with a line in the day. His return-to-work text moves from Wednesday into a source, with its block ids kept, so every discussion and quote still finds its words.
2. Placing a tree: tags, values and where each came from on blocks; the placed page; references as lines that open a page; `relay place`; a place button in the review panel after that.
3. Sources that aren't text: photos, recordings and files, each with what an agent read from it.

*How placing works (2026-12-11).* `relay place` places every tree he has. It writes one event, as his. A tree's page is a doc page named for its top point. The page carries that point's tag and values. Each point under it is a bullet whose text is the point's name. The bullet carries the point's tag and its other values. Its `point` holds the point's id, its discussion and the source blocks it quotes. A reference is a line of type `reference` that opens the page where its point lives. Placing finds a point by its id anywhere in the planner. A point he moved or renamed stays where he put it, and points accepted under it since go under it there. A point already placed is never written again, so an update he accepts after placing doesn't reach its block.

Held: what a source shows of an original that isn't text, how much of a block a day shows, and whether a placed point that he edits should send its edit back to the point.

**Adding to a schema, links by id, and queries** *(2026-12-12)*. Claude Duet, an agent Danny set up on the MCP server, read his trees, added tags and reported what got in its way. To add a tag, `define_schema` needed the whole schema sent again, with every tag, field and prompt as it was. Duet sent only its new tags. The planner saved them as a proposal to replace his schema with those tags alone, without an error. Nothing could take the proposal back. `read_schema` showed each prompt's name and variables but not its text. A link in a text field is a list of names split at commas, so a name with a comma in it became two names that matched nothing, and a name a little different from the point's name linked to nothing, again without an error. Search matches words and `find_related` shows at most eight results, so no tool could answer which points of one tag feed the points of another, or which decisions come up for review in a given month. Some plain points under a decision were its reasons, and nothing marked them so. Danny: "Let's get started on rectifying all of their concerns, I would agree and feel they are valid." So:

- *Adding to a schema.* `add_to_schema` takes only what is new: new tags with their fields, new fields for a tag the schema has, and new prompts. The planner writes the schema in use with those added, as a new schema that is in use at once (INV-PLN-019). A field or prompt with the name of one the schema has is refused unless it is the same.
- *Sending a whole schema.* `define_schema` still takes a whole schema. It refuses one that leaves out a tag, field or prompt of its parent unless `removes` lists it (INV-PLN-023). The error says how many it leaves out and points to `add_to_schema`. Its description says that `tags` is every tag of the new schema.
- *Taking a proposal back.* `withdraw_schema` takes back a proposal that no discussion reads with and no other schema came from (`schema.withdrawn`). The proposal's card in the review panel has a button that does the same for Danny. A withdrawn schema keeps its id. It is never shown as a proposal. It can't be chosen or read with.
- *Prompts in full.* `read_schema` shows each prompt's template.
- *Links by id.* A field of kind `link` holds links to points: other parts of the packet or the tree, earlier parts of the discussion, the points Danny has, and his goals. An agent writes a list of names, or ids where two things share a name. The planner finds each one and keeps its id, with its name as it was then. A name that matches nothing, or more than one thing, is refused (INV-PLN-024). The drawing, the trees and the outline show the linked point's name as it is now. Names in text fields still link as before. Turning his text fields into link fields takes a schema he chooses and updates he accepts, which an agent proposes.
- *Questions about what he has.* `query_points` lists the points he has, chosen by tag, by field values (a value, words in it, or a range of dates, months or numbers), by what they link to, and by the point they sit under. Each point shows its tag, its parents, its values, the points it links to and the points that link to it. A name in a text field that matches nothing is listed with it when the name is written as `[[Name]]`, or when the same field links somewhere for another point of its tag, so an agent can find a link that doesn't work. `find_related` takes a limit.
- *Reasons.* Once adding a tag is easy, an agent can add one, such as a Reason tag, and propose an update for each plain point that is a reason. The update gives the point the tag (an update with a tag gives a plain point that tag, as "Answering many at once" says). He accepts or declines each one.

Held: a point's parent is still kept by name, and a point can't yet be renamed. When it can, parents move to ids as links did.

**Tools added to the MCP server:** `read_schema`, `fill_prompt`, `find_related`, `list_new_blocks`, `read_discussions`, `read_trees`, `query_points`, `open_discussion`, `add_comment`, `propose_tree`, `add_to_schema`, `define_schema` and `withdraw_schema`. Deciding happens only in the planner, by Danny (INV-PLN-009). A schema that only adds is used at once (INV-PLN-019); any other is used once he chooses it.

*Done when:* an agent finds a new block over MCP and opens a discussion about it, with a suggestion and a question; the discussion appears in the review panel on Danny's device; his accept, decline or reply lands in the log as his; and the machinery's invariants hold for any generated schema.

*Next:* comparing two schemas over the same blocks. An agent reads, with schema B, blocks that were already discussed under schema A, and its suggestions are compared with Danny's decisions and with what he used later.

### Phase 5 · Retrievals and use *(started 2026-12-10)*

Danny's question on 2026-12-10: what are the primitives for working with this medium at scale, the "amino acids" of taking something in, considering it and using it, defined well enough that experiments can run on top of them. There are seven. In the planner's words:

| Primitive | What it is | In the planner |
|---|---|---|
| Mark | Something the person wrote | A block |
| Referent | What a claim is about | An anchor: a block's id, with its text quoted |
| Claim | What someone thinks a mark means | A comment, or a suggestion in one |
| Verdict | The person's answer to a claim | A decision |
| Lens | A way of reading marks | A schema |
| Retrieval | What the planner showed the person from memory, in order | `retrieval.surfaced` (new) |
| Use | A later act that names something shown | Read from an opening, a decision or a reply (new) |

The first five have existed since Phase 4. Retrieval and use are new, and they are the only two that can't be rebuilt later. What search listed on a given day, or which discussions the panel showed, is gone once the screen changes. Everything else is in the log and a new reader can compute it again. So this phase records them first. The planner at any moment is a fold over these events, so an experiment can replay a lens over past marks and score it against the decisions and uses that followed (5.4), with nothing shown to Danny.

"Retrieval" is the fabric's word (`CORPUS.md` §3, INV-FAB-010). The planner uses it, and no new word for the same thing (AGENTS.md directive 12).

**5.1 Recording what's shown and what's opened** *(this change; `DECISIONS.md` D-012)*.

- **A retrieval** (`retrieval.surfaced`) is written when search or the review panel shows something from memory. It holds an id, where it was shown (`search` or `review`), the query for search, and the candidates in the order shown. A candidate's rank is its place in that order, counting from 1.
  - Search records once each time the palette is used: when it closes after something was typed, or when a result is chosen. Its candidates are the blocks, pages, archived weeks and tasks it listed, never its commands. Nothing is recorded while Danny types.
  - The review panel records when it opens, naming the discussions it shows: at most three (INV-PLN-012), and none when there's nothing waiting.
- **An opening** (`planner.opened`) is written when Danny opens a page or an archived week, or chooses a result in search. An opening from search names its retrieval. Going back to this week, or to the guide, is not recorded.
- **A use is never written.** It is read from what came after, as in the fabric. A search retrieval was used when an opening names it and one of its candidates. A discussion the panel showed was answered when Danny decided on one of its suggestions or replied in it before the panel next opened.
- **Only Danny's devices write them** (INV-PLN-015), and they never change the planner or its discussions (INV-PLN-014). An agent's retrievals over MCP are held.
- **The measures** are a pure fold over the log (`src/retrieval/measure.ts`), the planner's version of the fabric's `compounding()`. For search: retrievals, how many were used, the rate, hit@3, mean reciprocal rank, and recent queries where nothing was opened. For review: how many discussions it showed, how many were answered, and the median minutes from the panel opening to an answer. Openings that no retrieval led to are counted as the fabric counts them, as missed: found some other way, such as the sidebar or a link. And R(t) itself: search retrievals where Danny opened something first written at least a day before, with a series by week, so its slope can be read. An agent reads all of it with the MCP tool `read_retrievals`.

*Done when:* a search on Danny's device, with a result chosen or not, lands in the log as one retrieval, with an opening when he chose; opening the review panel lands as one retrieval naming what it showed; `read_retrievals` reports both over MCP; and INV-PLN-014 to 017 hold.

**After 5.1**, each step starts when its trigger fires.

- **5.2 Anchors inside a block and beyond one.** A claim about a phrase in a block, a picture, or a whole page. The shape follows the W3C Web Annotation selectors: the quoted text with what comes before and after it, so the anchor still finds its place after edits around it. *Trigger:* the first discussion that needs to point at less than a whole block.
- **5.3 Claims beyond tags.** A link between two blocks, a summary of several, a claim about another claim. Each is a suggestion Danny decides on, as tags are. *Trigger:* an agent needing to say "these two are the same thread" and having no way to.
- **5.4 Shadow runs.** Replay a schema or a search ranking over past blocks and retrievals, keep what it would have suggested or shown apart from the log Danny sees, and score it against his decisions and what he opened. Phase 4's *next*, comparing two schemas, is one of these. *Trigger:* fifty search retrievals, or a second schema with discussions under it.
- **5.5 Interleaving.** To compare two rankings with Danny for real, merge their lists into one and credit the ranking whose result he opened. One person can't be split into two groups for a test, and interleaving needs no split. *Trigger:* a shadow run that finds a ranking worth trying.
- **5.6 Intake beyond typing.** A voice note, a photo or something forwarded arrives as a block that says where it came from, so marks, claims and decisions work on it as on typed ones. *Trigger:* Danny capturing by voice or from a share sheet.

### After Phase 5 · Nodes, and every way in *(direction, agreed 2026-12-10)*

Danny's direction on 2026-12-10, in his words: "the gold standard of WebMCP + agentic substrate + Cloudflare/local/PWA-sync + Schema.org + JSON-LD + optimized loading strategies + Discord butter-smooth native-app feeling input, always + Bear nervous system editor experience + Contentful content type variety and custom creator + quality editing experience," where "the new document is the primary medium," a "quick capture for a node linked on the daily page," and "when you're inside of the Contentful content instance then the Workflowy editor shows up," with "every single intake surface (web, PWA, Electron, mobile)" treated as a first-class citizen. Then "the tables/bulk editor/bulk fill views" he made in an earlier version, and "the Tana stuff." Sarah's UI is no longer the primary target. He agreed to the plan below the same day.

What it comes to:

- **One change in the data: a block becomes a node.** A node can be opened as its own page, carry tags with fields, and be linked from anywhere. A capture lands on today's page as a node. The "new document" is a line on the daily page that is also a page.
- **A type is a tag with fields.** A Contentful content type, a Tana supertag and a tag in a Phase 4 schema are one thing. Schemas are already data in the log, so a type creator is an editor for them. Each tag can carry a Schema.org name (`person` as `schema:Person`), and a typed node can be written out as JSON-LD.
- **A table is every node with one tag**, a column per field. Bulk fill by an agent is Phase 4's suggestions laid out as a grid, with Danny deciding cells.
- **Three ways in, one core.** The planner's screens, the MCP server and WebMCP. WebMCP is already in the planner from Sarah's code (`src/webmcp/`, `src/components/WebMcpTools.tsx`, actor `agent:webmcp`); the work is to make its tools and the MCP server's one set over `src/agent` and `src/discussion`.
- **Each device is a peer with its own log** (Phase 2). What differs between devices is how capture gets in: a tab, a global hotkey, a share sheet.
- **The floor under all of it** is INV-PLN-002 (16 ms) and INV-PLN-005 (nothing asks for structure while Danny writes). That is what "Discord smooth" and "Bear calm" mean here.

Kept: the log, the sync, the MCP server, schemas and discussions. None of them depend on Sarah's screens. The node editor is built as a new surface, and pieces move to it as they're ready, ⌘K search first.

The order, smallest first. Each becomes a phase with its own *done when* as it starts, and each passes the keystroke bench before it lands.

1. Phase 5.1: record what's shown and what's opened.
2. The node page: open any block as its own outliner page, with a link back to the day it came from.
3. Quick capture into today's page from anywhere. Then the devices, one at a time: the PWA back, with an update path this time (it was retired for serving old builds; see `retirePWA` in `src/main.tsx`); the share sheet on phones (Android through the PWA, iPhone through a native wrapper or a Shortcut); a global hotkey in Electron.
4. Tags with fields on nodes, an editor for types, Schema.org names, JSON-LD out.
5. Table views per tag, bulk edit, and bulk fill through suggestions. The views Danny made in an earlier version are read before this step.
6. WebMCP and the MCP server as one set of tools over the same core.

**How entities fill.** Later the same day Danny said how he means entities to fill: agents help him "parse out and fill in the entity using mostly natural language through communication"; he can "fill it out by hand too"; or "an agent can propose one entirely." The aim is "a scalable chunking and parsing of related nodes from interactions brought into a meaning graph and stored, with progressive deduplication of nodes." Where each part stands:

- **Filling through conversation** works now (Phase 4). An agent reads a block, asks one question, and suggests tags with field values. Danny accepts, declines, defers or replies. An agent answers a reply with new suggestions. One sentence can give several types: tried on 2026-12-10 with the 2025 schema, one line gave an encounter, a person and a piece of music.
- **Filling by hand** comes with step 4's editor, which sets a tag's fields on a node directly. Changing a suggestion's values before accepting it is the fourth decision under step 5, "accepted with a change."
- **An agent proposing a whole entity.** Today a suggestion tags a block Danny wrote. A node that is not one of his blocks, such as the person a block mentions, needs step 2 (a block becomes a node) and a field that points at a node (step 4). Suggestions that depend on each other (step 5) let accepting one accept the other.
- **Chunking.** A block was the only chunk until trees (Phase 4, "Trees"). An agent now gathers points from several paragraphs into one tree. The planner cuts it into packets. *Proposed, not settled:* a long capture, a voice note or a forwarded message stays whole as Danny gave it, and an agent anchors a discussion on a part of it, quoting that part, so the parts are discussed one at a time and his text is never cut.
- **Progressive deduplication.** An agent matches a name against the nodes that exist before it proposes a new one (`cathedrals`' resolver, step 4). It can also suggest that two nodes are one, which Danny decides like any other suggestion. A merge keeps both ids, one pointing at the other, so links and the log's history still resolve. This is listed under step 4 below.

**Tending the graph** *(2026-12-10, D-014)*. Danny then said what the agents and the MCP server are for: "an interface for the graph to help the agent to be as advanced with maintaining it on behalf of the user as possible, inclusive of hygiene and deduplication and continuous improvement over time as a cyclic property of its tilling of the soil." The agents represent his meaning: they propose, and he decides. `DECISIONS.md` D-014 keeps his words, the agent's reading of them, and six commitments every later step keeps. What the cycle still needs, in the order it would come:

- **A reader that runs on a schedule** is the cycle itself. It is held under Phase 4 as "a reader that runs without a session." Each pass would read what is new, what was answered and what has faded, and propose at the pace of his answers.
- **Merge suggestions** are the deduplication (step 4, above).
- **Returning to what was set aside.** Declined and faded suggestions stay in the log. *Proposed, not settled:* a later pass offers one again when new writing shares words with it, saying why.
- **Older writing returning.** `{related}` and `find_related` already reach archived weeks and pages, so an old block can come back next to a new one through a suggestion.

Earlier versions of this application, in repositories Danny linked on 2026-12-10, are read after this plan was written, so what they add can be seen against it. What they add goes into the steps above or the held list, as Danny chooses.

### What the earlier versions add *(read 2026-12-10)*

Danny linked three earlier repositories on 2026-12-10 and asked for what they offer "at full volume": he expects the direction to lie where they converge, and would rather combine them than filter them. Each was read by its own agent after the plan above was written. Everything they offered is listed under the step it fits, with where it lives. Only what would break the floor (INV-PLN-002, INV-PLN-005) or a refusal the house already made is left out, at the end, with the reason. The table, bulk edit and bulk fill views are in none of the three; where they are is Danny's to say.

`living-graph` is the seed of December 2025. `dyerverse` holds the 2025 design documents and a small reflection app. `cathedrals` is the engine: the clone is the February branch `codex/phase0-gate-a`, and its September `main` was read too. Paths are in those repositories.

**Step 1, retrievals and use.**

- Why each result was shown: a score on each of three measures and the log position the query ran at (`cathedrals` `src/ports/query-read-model.ts:16-46`; the fabric's INV-FAB-010 asks the same). Search's scores are inside `search.ts`, which is harvested and below the bar, so 5.1 records the order and the query; the score is recorded once `search.ts` is rewritten, which the node page needs anyway. Until then a score can be computed again from the log and the code of that day.
- Time from shown to decided, and acceptance by schema and by agent (`cathedrals` `src/adapters/sqlite/migrations/0001_init.sql:57`, `PRAXIS-ENGINE.md:1336-1410`). Time from shown to answered is in 5.1's measures; the rest follows.
- Acceptance for each prompt: a comment names the prompt it came from, and the measures read Danny's decisions per prompt (`dyerverse` `COMPONENT_INTERFACE_CONTRACTS.md:265-266`, `REFLECTION_ENGINE_DESIGN.md:113, 136`). One optional field on a comment.
- Attention read from openings: a score that fades with time, from openings, recent edits and returns, and pairs of things opened together, proposed as links for Danny to decide (`living-graph` `tasks.md:240-267`, `bootstrap.md:1111-1133`). Both are folds over `planner.opened`. Once links exist, an opening also says it came through a link, which splits "missed".
- Discussing what Danny returns to: untagged blocks opened or linked often, listed for an agent beside `list_new_blocks` (`dyerverse` `REFLECTION_ENGINE_DESIGN.md:208-225`, `ENTITY_SYSTEM_DESIGN.md:233`). This is one way to find the first type "from what recurs".

**Step 2, the node page.**

- Links between nodes: `[[name]]` and `[[text|name]]`, kept by id so they survive a rename, shown as broken when the target is gone, with duplicates and links to the same page dropped, and suggestions after typing `[[` (`living-graph` `src/domain/body.ts:51-118`, `src/application/createEntity.ts:58`; `cathedrals` `docs/contracts/WIKILINK_SPEC.md:45, 252, 407, 437-450, 466`). Backlinks are read from block text, so nothing is added to the write path.
- A node's outgoing and incoming links in one read (`living-graph` `src/domain/ports.ts:44`).
- The layout of a node's page: its type, title and status, the body, then its connections grouped by kind, each one opening its node; deleting says how many connections go with it (`living-graph` `DESIGN.md:329-344, 950-998`, `components/ui-overlay-components.md:307`).
- The authoring keys: create with only a body, link from the selected node and then pick its kind, arrows to move along links, Enter to focus, `?` for the list of keys (`living-graph` `DESIGN.md:882-925`, `components/core-hooks.md:592-695`). In the planner each needs a modifier, since a bare letter is typing. The same verbs can be step 6's tool list.
- A block that shows another node in place (`cathedrals` `NORTH_STAR.md:651`).

**Step 4, types.**

- A field that points at another node, one or several, and fields for a web address and a scale (`dyerverse` `ENTITY_MODEL_DISCUSSION.md:68-149`). JSON-LD needs it to write `@id` links. This ends the wait on the held "field that points at another block".
- Typed links with an origin (declared, discovered or emergent) and an optional note, with rules per kind, such as no cycles in "version of" (`living-graph` `src/domain/relation.ts:13-23`, `bootstrap.md:703-708`). The kinds come from the engine's set (`cathedrals` `ACCEPTANCE.md:123`), not a new list.
- Inherited fields: a tag can extend another and take its fields, as Tana's tags and Schema.org's types do, with a base tag as `schema:Thing` (`dyerverse` `ENTITY_MODEL_DISCUSSION.md:54-64, 157-158`).
- Types as nodes: a tag is a node that can be opened, linked and extended, and a type is an "is a" link (`cathedrals` Decision 30, `docs/architecture/DECISIONS.md:752`, `src/app/services/recognize.ts:26`). Danny's answer on 2026-12-10: not for now, since it can be added later (D-013). It is held below.
- Changing a node's type keeps its id (`living-graph` `bootstrap.md:579`, `CONSTITUTION.md:374`).
- Merging two nodes that are one: an agent suggests it, Danny decides, and both ids stay, one pointing at the other (Danny's "progressive deduplication of nodes," 2026-12-10).
- Matching a name to a node that already exists, by exact name, other name, last name, first name or normalized text, each with a score (`cathedrals` `src/app/services/resolver.ts:64-139`), so a suggestion points at the person node Danny already has.
- Danny's 2025 type list: 35 types with fields, written for Tana (`dyerverse` `ENTITY_MODEL_DISCUSSION.md:68-149`; its Section VI, lines 184-193, is the 2025 plan for Tana and matches steps 2 and 4). Danny chose on 2026-12-10 to bring all 35 in (D-013). They go to his planner as one schema through `define_schema`, with v0 as its parent and v0's prompts, so that comparing the two compares only their tags. The schema stays out of git: `dyerverse` is private, and `DYERVERSE.md` leaves the lineage's visibility to Danny. The fields every type shares in the 2025 model (name, description, layer, domain, the three states, related entities) wait for inherited fields, above. A field that points at another type is a text field of names until a field can point at a node. Once discussions run under the schema, 5.4's trigger fires.
- An import from Tana, private by default (`cathedrals` `NORTH_STAR.md:468`).

**Step 5, tables and bulk fill.**

- Saved views: a hand-picked list, or a filter over type, status and fields (`living-graph` `bootstrap.md:714-738`). A table view is one of these.
- A confidence and a reason on each suggestion (`living-graph` `bootstrap.md:1320-1350`; `cathedrals` `src/domain/types/pending.ts:15-29`, `docs/architecture/EPISTEMIC_INTAKE_TRIADS.md:178`). The grid shows the least certain first, and the measures check whether confidence predicts what Danny accepts.
- Suggestions that depend on each other: a cell that points at a proposed node waits on that node; accepting the cell accepts the node, and declining the node withdraws its cells (`cathedrals` `pending.ts`, `PRAXIS-ENGINE.md:646-723`).
- Deciding many at once: select, accept the selected, decline all, a key for each (`cathedrals` Decision 24, `DECISIONS.md:621-661`). Of the four batch modes in `PRAXIS-ENGINE.md:874-910`, only "batch confirm" and "review exceptions" leave every decision to Danny.
- A fourth decision, accepted with a changed value, which bulk fill needs (`cathedrals` "modified then blessed"). It ends the wait on the held "editing a suggestion's values".

**Step 6, one set of tools.**

- Tests that two ways in give the same result: one script of calls run through two back ends, with the resulting state and event kinds compared (`cathedrals` `src/tests/parity/runtime-switch-invariance.test.ts`, `src/tests/helpers/runtime-parity.ts`, Decision 32). Here: one script through WebMCP and through the MCP server, and the same across two devices for step 3.

**Left out, and why.**

- A link to a new page waiting for approval (`cathedrals` `WIKILINK_SPEC.md:182`), and suggestions while he writes (`dyerverse` `REFLECTION_ENGINE_DESIGN.md:160-176`): INV-PLN-005.
- Rating things from 1 to 10 (`dyerverse` `DSPY_BACKEND_ARCHITECTURE.md:276-314`): use is read from later acts (INV-PLN-017).
- The canvas, its layout and minimap (`living-graph`): the sky already holds it, and the planner is an outliner. A data layer that waits for the server before the screen changes (`living-graph` `components/data-layer.md:114-118`): INV-PLN-004.
- The LDP format and its parsers, the keyword prompts, the DSPy backend, Effect, Vectorize and the engine's other runtime: the house kept them as lineage, and the planner's log, schemas and agents do these jobs. A third list of link kinds, and the engine's metabolic names: directive 12.

Three tensions were named here, and Danny settled them on 2026-12-10 (D-013):

- `living-graph`'s Article VII (`CONSTITUTION.md:184-190`) leaves out task lists and calendars. The planner keeps both.
- `cathedrals` Decision 23 says attention is never stored. It is dropped: 5.1 stores what was shown and opened, as the fabric does.
- The house refuses reading time as a metric on people (`DYERVERSE.md:178`; `dyerverse` `TECHNICAL_MANIFESTO.md:237-241`). In the planner, the time Danny spends with something he opened may count as his use of it, for his own analysis. It is held below. The refusal still holds for the site's visitors.

### Alongside, from now — Making it Danny's

At agent speed, in small diffs, each toward something Danny needs:

- rewrite, file by file, every function that fails the house's bar, until the ratchet has nothing left to ignore and the planner is all Danny's. At the move, 40 functions ran over the 80-line limit, the longest 948 lines in the store. Touching a harvested file brings all of it to the bar in the same change; for the large ones, the rewrite goes first in a change of its own, so the history reads rewrite, then feature;
- filter out the features he doesn't use (social pages, boards, Gantt, kickoff, calendar and screenshot import are kept only for now);
- soften what reads as debt: a carried item's count of weeks, the hours-against-capacity tally;
- make voice capture first-class;
- bring in the house's material: umber, paper grain, its two serifs;
- give it a name and a mark of its own.

Every harvested file a change touches carries the notice that it was modified (see HARVEST.md), and from then the house's whole bar holds it.

---

## Held, each with what would end the wait

- **The name.** `planner` is a placeholder. *Trigger:* Danny's word.
- **Event kinds beyond the generic change.** *Trigger:* the first reader, an agent or the fabric, that needs meaning a block diff doesn't carry. *Fired 2026-12-10 for discussions (Phase 4, D-011), and again for retrievals and openings (Phase 5, D-012); the document's own changes stay generic.*
- **A conflict policy finer than block by block.** Two devices editing the same item at once: the later edit, in the log's order, wins that item. *Trigger:* the first conflict that's actually felt.
- **Undo across devices.** Undo steps back through whole snapshots of this device's planner, so undoing just after another device's change can take that change back too. *Trigger:* undo making a remote change disappear, once, for real.
- **Two tabs offline.** Each tab sends what it wrote, but a tab that closes offline leaves its unsent changes to the next tab that opens; one that had already moved its floor past them can miss them until they're found in the local log. *Trigger:* a lost change traced to two tabs.
- **The timing of keystrokes as data.** The fabric's charter asks capture to keep inter-keystroke intervals. *Trigger:* Danny wanting them.
- **Pruning the dormant shapes** for boards, Gantt and social pages in the types and the store. *Trigger:* Phase 1's event schema, or filtering those features out.
- **Sarah's later work.** `scripts/harvest.mjs pull` merges it in three ways, from the version each file started from; `take` brings in a file she adds. *Trigger:* she publishes something wanted.
- **What the Microsoft sign-in and three.js are for.** `@azure/msal-browser` and `three` came with the harvest, and are worth understanding before they're kept or cut. *Trigger:* Danny's revisit.
- **The bench in CI.** *Trigger:* Phase 1 touching the write path.
- **The pull, on its own.** `to-fabric` runs when Danny runs it; a session sees the week as it was at the last pull. *Trigger:* a session reading a week that's out of date, or Danny wanting it at session start (D-009 reopens).
- **An export in parts.** `GET /export` answers the whole log in one response, and Settings reads the whole log into one file. Five years of typing renders in under a second, so neither strains yet. *Trigger:* an export past tens of megabytes, or one the Worker can't hold in memory.
- **Supertags, and instructions from the live schema.** The MCP server's instructions come from `src/agent/model.ts`, a static description of the model. *Trigger:* the first typed block with fields. *Since Phase 4, tags and fields live in a schema that agents read with `read_schema`; the instructions say where to find it.*
- **Comparing schemas.** Running schema B over blocks discussed under schema A, scored against Danny's decisions and later use. *Trigger:* a second schema with discussions under it.
- **Editing a suggestion's values.** Today a suggestion is accepted, declined or put off as it stands; Danny can reply with what he'd change. *Trigger:* Danny wanting to change a value in place.
- **A field that points at another block.** Fields are text, number, date or choice. *Trigger:* a schema that needs one tag to point at another, such as a question that belongs to a thread.
- **Accepted tags in the fabric's folder.** The folder `to-fabric` writes shows the blocks, not their tags. *Trigger:* a session that needs a block's tags.
- **The review's limit and fade.** Three at a time, fading at fourteen days, "later" returning at three. *Trigger:* Danny feeling either one in use.
- **A reader that runs without a session.** A model call in the Worker that opens discussions as blocks are written. *Trigger:* Danny wanting discussions without asking an agent for them (D-011 reopens).
- **More adapters for the reading.** A scheduled `claude -p` on Danny's own machine that runs the `discussing` skill; a model call in the Worker; a local model. Each would call the same core and write the same events. *Trigger:* Danny wanting discussions to appear without opening a session.
- **A log with no Worker.** The same core over the fabric's local JSONL log, for a planner that runs on one machine. *Trigger:* Danny wanting the loop closed without Cloudflare.
- **An agent's name checked by the server.** An agent names itself (`agent:<name>`) in what it writes; nothing checks the name against the OAuth client. *Trigger:* an agent Danny didn't connect writing in his planner, or two clients that need to be told apart for sure.
- **Choosing a schema in the planner.** The review panel shows a proposed schema with a button to use it; there's no editor for schemas in the planner. *Trigger:* Danny wanting to change a schema himself.
- **Undo from Claude.** An agent edit is one event, but no tool takes it back yet. *Trigger:* Danny wanting to undo an agent edit from a Claude client.
- **The queries typed on the way.** Search records the query it closed on, not the ones Danny typed and changed before it. *Trigger:* a missing name for a page that only the earlier queries would show.
- **Names a page is also found by.** `read_retrievals` lists recent searches where nothing was opened; an agent could propose another name for a page from them (the fabric's aliases). *Trigger:* the same words searched twice with nothing opened.
- **An agent's retrievals.** The MCP tools `search` and `list_new_blocks` show an agent things from memory. What it cites or edits next would be its use. *Trigger:* comparing how agents and Danny find things, or the fabric reading the planner's retrievals.
- **Use beyond opening and answering.** Copying from what search found, or editing it, are uses too. So is the time Danny spends with something he opened, which D-013 allows for his own analysis. It can be read from the openings already recorded, as the time until the next opening, with a limit for a planner left open. *Trigger:* a measure that opening and answering can't explain.
- **A tag as a node.** A tag that can be opened, linked and extended, with a type as an "is a" link (`cathedrals` Decision 30). Danny said not for now (D-013). *Trigger:* Danny's word, or a tag that needs a page of its own.
- **The budget on this machine.** The container that measured Phase 2 misses 16 ms by about 2 ms on every build, the one before the sync included (see "With the sync"). *Trigger:* a measurement on Danny's own machine, or a container that measures as the earlier one did.

---

## What stays true

| Id | Invariant | Checked by |
|---|---|---|
| INV-PLN-001 | Nothing typed lives only in memory: every keystroke that changes what's on screen reaches the log | `bench/keystroke.mjs`, every key on both paths |
| INV-PLN-002 | p99 keystroke to persisted write is at most 16 ms at five years' size | `bench/keystroke.mjs` |
| INV-PLN-003 | The same log always projects the same planner | `src/log/adapter.test.ts`, a property test |
| INV-PLN-004 | Writing never waits on the network | the sync design (Phase 2) |
| INV-PLN-005 | Nothing asks for structure at the moment of writing | review, against the aim |
| INV-PLN-006 | An agent's change says who and why, and can be taken back whole | the event schema; `undo_last` |
| INV-PLN-007 | Every harvested file changed since the harvest carries the notice | `pnpm planner:check`, and CI's `planner` job |
| INV-PLN-008 | Every harvested file changed here meets the house's bar in full | the ratchet in the house's `eslint.config.js`, in `pnpm lint` |
| INV-PLN-009 | Only the person decides: a decision or a schema choice by any other actor is refused at the event schema | `src/log/events.ts`; `src/discussion/fold.test.ts` |
| INV-PLN-010 | The discussion machinery holds for any schema: it names no tag, and a suggestion is checked against the schema its discussion was opened with | the property test in `src/discussion/machinery.test.ts` |
| INV-PLN-011 | A discussion never changes the planner document. Only the person's own act does, such as placing a tree they accepted or taking in a source | the property test in `src/discussion/machinery.test.ts` |
| INV-PLN-012 | The review shows at most three discussions, never one that has faded, and no count of what's waiting | `src/discussion/review.test.ts` |
| INV-PLN-013 | An agent's comment that uses a refused phrasing is not written. Neither is a packet whose text is more than one short question, that has more than eight parts, or that has a part with no confidence | `src/discussion/changes.test.ts` |
| INV-PLN-014 | Retrievals and openings never change the planner or its discussions | the property test in `src/retrieval/events.test.ts` |
| INV-PLN-015 | Only the person writes retrievals and openings: one by any other actor is refused at the event schema | `src/log/events.ts`; `src/retrieval/events.test.ts` |
| INV-PLN-016 | A retrieval names what was shown, in the order shown: search's listed results without its commands, or the review panel's discussions | `src/retrieval/shown.test.ts` |
| INV-PLN-017 | A use is never written; it is read from a later opening, decision or reply | the event schema has no use event; `src/retrieval/measure.test.ts` |
| INV-PLN-018 | A quote's words are in one of its discussion's blocks, or in what the person wrote in the discussion: a packet with a quote found in neither is not written | the property test in `src/discussion/packet.test.ts` |
| INV-PLN-019 | A schema that is a child of the one in use and only adds tags, fields or prompts to it is in use from its definition; any other waits for the person's choice | the property test in `src/discussion/growth.test.ts` |
| INV-PLN-020 | A discussion's number is its place in the order discussions were opened, and never changes | the property test in `src/discussion/fold.test.ts` |
| INV-PLN-021 | A tree is cut into packets of at most five points. Every point is in one packet, in the tree's order, parents before their children. A branch of five points or fewer is in one packet | the property test in `src/discussion/tree.test.ts` |
| INV-PLN-022 | Placing trees never removes a block or changes one that was there, except to add blocks at the end of a placed point's children. Each point is placed once. Placing again with nothing newly accepted changes nothing | the property test in `src/outline/place.test.ts` |
| INV-PLN-023 | A schema an agent writes keeps every tag, field and prompt of its parent that it doesn't list in `removes`. Adding to the schema in use gives a schema that keeps all of it and is in use at once. A withdrawn schema is never in use, never shown as a proposal, and never read with | the property tests in `src/discussion/growth.test.ts` and `src/discussion/fold.test.ts` |
| INV-PLN-024 | Every link a packet writes holds the id of a point, a part or a goal that exists when it is written | the property test in `src/discussion/links.test.ts` |
| INV-PLN-025 | A device never passes over an event in the shared log: it applies the next one or stops | the property test in `src/sync/replica.test.ts`; `src/sync/client.test.ts` |
| INV-PLN-026 | Combining typing changes neither the planner nor what is confirmed: the combined events give the same planner, and each keystroke's step is covered once | the property test in `src/sync/typing.test.ts` |
| INV-PLN-027 | A snapshot and the events after it give the same planner as every event | `worker/snapshots.test.ts` |
