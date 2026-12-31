# The planner's words

These are the names the planner's code, its documents and its agent-facing text use. Use them as written: in a function name, a comment, a tool description or an error message. When a new concept needs a name, add it here in the same change (AGENTS.md directive 19).

## What the person writes

- **Planner.** The whole document: the current week, the pages, the archived weeks and the settings.
- **Week.** The current week. It has a block list for each day and an intention.
- **Day.** One of the week's block lists: `mon`, `tue`, `wed`, `thu`, `fri`, `weekend` and `notes`.
- **Intention.** One line of plain text for the week.
- **Archived week.** A past week, kept read-only in the archive.
- **Block.** One unit of content, with an id, a type and text. Types: todo, bullet, number, toggle, h1, h2, text, image, table, goal, rule, calendar, source (a line that opens a source) and reference (a line that opens the page where a point lives). A block can hold child blocks.
- **Page.** A named document in the sidebar, of kind doc, list, journal, board or source. Sarah's code calls a page a `List` (`types.ts`, the store); in new code and in agent-facing text, say page.
- **Source.** One thing given to the planner whole, kept as it came: a pasted text, a journal entry, a summary an agent wrote that the person approved, a photo, a recording or a file. It is a page of kind `source` that the person reads and no one edits. It says what it is, when it came and who it came from. Its parts are blocks, which discussions read and quote. A day it came in on holds one line that opens it.
- **Outline.** The blocks the person keeps and edits, nested under one another, each able to carry a tag and its values. It is where meaning goes once the person has decided on it.
- **Entry.** One dated section of a journal page.
- **Column.** One column of a board page.
- **Scheduled date.** A date on a page that holds blocks for that day.
- **Goal.** A block of type goal on a goals page. Other blocks can link to a goal by its id.
- **Goals page.** A page marked for goals, or any page that holds a goal block.
- **Draft.** Text typed into a "+ Add" line and not yet entered as a block. A draft is saved per place.

## How it is stored

- **Log.** The device's list of events, in IndexedDB. The planner is computed from it.
- **Event.** One record in the log: `planner.seeded` (the first document), `planner.changed` (a list of ops), `planner.drafted` (a draft's text), or one of the discussion, retrieval and opening events below. Each event has an actor, a time and, for an agent, a `because`.
- **Op.** One change to the document: `set`, `unset`, `insert`, `move` or `remove`. A path addresses list items by id, not by position.
- **Step.** An event's position in one device's log.
- **Projection.** The planner computed from the log up to a step.
- **Checkpoint.** A stored projection, so opening the planner does not replay the whole log.
- **Actor.** Who made an event: `runtime`, `import:localStorage`, a person, or `agent:<name>`.

## How devices share it

- **Device.** One browser that holds the planner, with its own log.
- **Shared log.** The server's ordered list of every device's events for one person.
- **Seq.** An event's position in the shared log. The server numbers events without gaps.
- **Origin and origin step.** The device an event came from, and its step on that device. Together they identify an event, so the server stores it once.
- **Piece.** Part of one event's JSON text. A large event is sent as several pieces.
- **Replica.** A device's copy of the shared log: the confirmed events, plus its pending events applied on top.
- **Confirmed.** Events the server has sent back with a seq.
- **Pending.** Events this device wrote that the server has not sent back yet.
- **Covers.** The steps of the earlier typing that was combined into one event before it was shared (`src/sync/typing.ts`). Each keystroke keeps its own event in the device's log.
- **Snapshot.** The shared log's projection through one seq. The server keeps the latest and sends it to a device that is far behind, with the events after it (`src/sync/snapshot.ts`).
- **Outdated.** A device whose build cannot read the shared log's next event. It stops syncing, keeps what is written on it, and asks for a refresh.
- **Messages.** A device sends `hello` (its device id and the last seq it holds) and `append` (pieces). The server sends `welcome` (the length of the shared log), `snapshot` (one part of the latest snapshot), `shared` (pieces with their seq) and `refused` (an event it will not store, with the reason).
- **Secrets.** The API keys a person enters in settings. They stay in the device's own log and are never sent to the server.
- **PlannerRoom.** The Durable Object that holds one person's shared log. The class name stays as it is, because renaming a Durable Object class needs a migration.
- **Tenant.** The person a request belongs to, read from Cloudflare Access: the email in the token Access signed, or for a service token, the person its client id is paired with.
- **Service token.** A token the person issues in Cloudflare Access so a program can reach the planner's sync door as them without signing in. The relay uses one.
- **Sync door.** `POST /sync`. It takes a list of messages and answers with a list, as a socket that opens, sends them and closes would be answered.

## How agents reach it

- **MCP server.** The Worker's `/mcp` endpoint, which lets Claude read and edit the planner (DECISIONS.md D-010).
- **Tool.** One operation the MCP server offers, such as `read_week` or `add_blocks`.
- **Edit.** One change an agent asks for. Each edit becomes one `planner.changed` event with actor `agent:claude` and the agent's reason as `because`.
- **View.** A plain-text rendering of part of the planner for an agent: the overview, a page, a week, or search results.

## How agents discuss it

- **Schema.** A set of tags and prompts that agents read the planner with. It is stored in the log as a `schema.defined` event, has an id, and names the schema it came from. Tana calls a tag a supertag.
- **Starter schema.** The schema with id `v0`, defined in code (`src/discussion/starter.ts`) and used until the person chooses another.
- **Schema in use.** The schema the person chose last (`schema.chosen`), or one an agent defined later that only adds to it, or the starter schema.
- **Addition.** A schema an agent defines as a child of the schema in use that keeps each of its tags, fields and prompts and adds at least one. It is in use from its definition (`src/discussion/growth.ts`). An agent sends only what is new with `add_to_schema`. The planner writes the whole schema. A new schema that changes or removes anything is a proposal, and waits for the person's choice.
- **Proposal.** A schema that changes or removes something in the schema in use. It waits for the person to choose it. `define_schema` writes one, and refuses it if it leaves out anything of its parent that its `removes` doesn't list.
- **Withdrawn schema.** A proposal taken back by an agent with `withdraw_schema`, or set aside by the person in the review panel (`schema.withdrawn`). It keeps its id, and is never shown, chosen or read with. A schema that a discussion reads with, or that another schema came from, can't be withdrawn.
- **Tag.** A kind of thing a block can be, such as person or question. A tag has a name, a description and fields.
- **Field.** A named value a tag carries, of kind text, number, date, choice or link. A choice field lists its options. A link field holds links.
- **Prompt.** A template in a schema, with variables in braces such as `{block}`, that the planner fills from what is around a block. An agent fills one with `fill_prompt`.
- **Prompt variable.** One of the names a prompt can use: `block`, `place`, `children`, `intention`, `week`, `tags`, `decisions` and `related`. The list is fixed in code.
- **Related.** Other blocks and accepted suggestions that share words with a block. A word counts for more the fewer texts hold it. An agent reads them in the `related` prompt variable, or asks for them with `find_related` at any point, to find links.
- **Discussion.** A thread about one or more blocks, read with one schema. It holds comments. Opened by `discussion.opened`.
- **Number.** A discussion's place in the order discussions were opened, counting from 1. It never changes. A packet's number is its place among the discussion's packets, so 7.2 is the second packet of discussion 7 and 7.2.5 its fifth part. The relay and the MCP tools take numbers wherever they take ids.
- **Anchor.** The id of a block a discussion is about, with the block's text from when the discussion was opened, or from when a comment brought the block in.
- **Comment.** One message in a discussion, by an agent or by the person (`discussion.commented`). An agent's comment can carry suggestions, and is then a packet.
- **Packet.** An agent's comment that carries suggestions: one reading of a block, at most five parts, and at most one short question as its text. It is what crosses from an agent to the person. The planner draws it (`src/discussion/packet.ts`). Danny's word.
- **Suggestion.** One tag, with values for its fields, or words with no tag, proposed for one anchored block. It is one part of the packet that carries it, and is also called a part or a point.
- **Point.** A part as a node of a tree: it can sit under a parent and have points under it. A plain point has no tag, only its words, in the value `text`.
- **Parent of a point.** The name of the point it sits under: a part of the same packet, a part of an earlier packet in its discussion, or something the person has. A point keeps its parent until the person accepts an update that gives it another. An update whose parent is `null` moves the point to the top, where it is the root of a tree of its own.
- **Reference.** A point shown in a place where it doesn't live. A point lives under one parent, or at the top. When the person accepts a move, the point goes to its new place and a reference stays in the old one, shown as ↗ with where the point lives now. A move to a place that holds a reference to the point takes that reference away.
- **Placing a tree.** The person's act of writing a tree they accepted into the outline, as a page of nested blocks named for its top point. Each block keeps its point's tag, its values and where it came from: its discussion and the source blocks it quotes. Placing again adds what has been accepted since, and never removes a block or writes over an edit. A placed point is a bullet whose text is the point's name, and its `point` holds the point's id, its discussion and the source blocks it quotes. Placing finds a point by that id anywhere in the planner, so each point is placed once (`src/outline/place.ts`, `relay place`).
- **Tree.** A point the person has with points under it, and every point under those. Each tree is shown as a page named for its top point (`read_trees`). An agent proposes a tree in one call (`propose_tree`). The planner cuts it into packets of at most five points (`src/discussion/tree.ts`).
- **Quote.** The words a suggestion's value came from: those of one of the discussion's blocks, or what the person wrote in the discussion, such as a reply or a revision. The planner refuses a quote whose words are in neither.
- **Inferred.** A value with no quote: the agent's guess, shown apart from what the person wrote.
- **Confidence.** The agent's estimate, from 0 to 1, that the person will accept a suggestion.
- **Name of a part.** The value of the first text field of its tag whose name ends in name, text or title, such as `name` or `Title`. A plain point's name is its words. Two names are the same when they differ only in case, in spacing, or in curly or straight apostrophes and quotation marks.
- **Link.** A value that points to another part, to a point the person has, or to a goal. In a link field, an agent writes a list of names, and the planner keeps each one as the id of what it names, with the name as it was then (`src/discussion/links.ts`). A name that matches nothing, or more than one thing, is refused. `Name #Tag` picks among points with the same name, and an id picks any one thing. The drawing, the trees and the outline show the name as it is now. A text value can also link by name: it holds names separated by commas, or by semicolons when a name holds a comma, and `[[Name]]` in any text value links to that name, as in Tana. The drawing shows a link on its value: an arrow and the part's number, or ✓ for something the person has.
- **Query.** A question about the points the person has, asked with `query_points`: points of a tag, with field values that match, that link to a point, or that sit under a point. Each point is shown with its parents, its values, its links and the points that link to it (`src/discussion/query.ts`).
- **Drawing.** A packet as the planner shows it: the block with its quoted words marked by part number, and a chip for each part with its links. The same drawing is rendered as text for agents and as a card in the review panel.
- **Calibration.** For each band of confidence, how many suggestions the person accepted, declined or put off. `read_retrievals` reports it.
- **Answer.** The person's reply to a whole packet: take it, with any parts dropped, or put it off. Taking accepts the parts still ticked and declines the dropped ones. Putting it off puts every open part off (`src/discussion/answer.ts`).
- **Answer sheet.** Several answers at once, one a line, that the relay writes together: a packet taken whole or with parts dropped, a packet put off, a part revised, or a reply.
- **Relay.** A device of the person's that a session runs (`scripts/relay.ts`). It shows the review in the session, writes the person's answers and replies, takes in what they write as a source, and places the trees they have. It writes only what the person chose in the session.
- **Decision.** The person's answer to one suggestion: accepted, declined, revised or later (`discussion.decided`). Only the person decides. If the person decides on a suggestion more than once, the latest decision is used.
- **Revision.** A decision that a part is close but not the person's, with their words for what they mean. An agent answers it with a new packet.
- **Update.** A part with the same name as a suggestion the person accepted. Their tags are the same, or one of the two has none. Accepting it changes what they have. Each value it gives replaces the old one, and so does its parent. The rest stay. A tag given to a plain point replaces its words with the tag's values.
- **Waiting.** A discussion is waiting on the person when an agent spoke last, or a suggestion has no decision, or a suggestion put off with later is due again.
- **Faded.** A waiting discussion whose last comment or decision is more than fourteen days old. It is not shown.
- **Review panel.** The panel, opened from the sidebar, that shows at most three waiting discussions.

## What it shows and what is used

- **Retrieval.** What the planner showed the person from memory at one moment, in order: a search's results, or the discussions the review panel showed (`retrieval.surfaced`). The fabric uses the same word for the same thing.
- **Candidate.** One thing a retrieval showed. Its rank is its place in the retrieval's list, counting from 1.
- **Target.** Something the person can open: a block, a page, an archived week or a task on a Gantt page, named by its kind and id.
- **Opening.** The person opening a target (`planner.opened`): a page or an archived week, or a result chosen in search. An opening from search names its retrieval.
- **Use.** A later act that names a candidate: an opening from a search retrieval, or a decision or reply in a discussion the review panel showed. A use is never written as an event; it is read from these.
- **Answered.** A discussion the review panel showed, in which the person decided on a suggestion or replied before the panel next opened.
- **Missed.** An opening that no retrieval led to: the person found it some other way, such as the sidebar or a link. The fabric counts missed the same way.
- **R(t).** The number of search retrievals in which the person opened something first written at least a day before. The fabric's measure of whether memory compounds, counted for the planner.
