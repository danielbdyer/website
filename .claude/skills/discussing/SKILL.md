---
name: discussing
description: Use when Danny asks an agent to read his planner and take part in its discussions: find what he wrote that no discussion is about yet, open discussions with a question and suggested tags, reply where he has replied, or propose a new schema. The thinking happens in this session. The planner's MCP server stores what the session writes. Covers the discussion tools, the schema, the review panel's limit of three, and what only Danny decides.
---

# Discussing in the Planner

The planner stores three things separately: what Danny writes, what an agent thinks it means, and what he decides (`apps/planner/EPIC.md` Phase 4, `DECISIONS.md` D-011). This session does the thinking. The planner's Worker does none of it: it checks what the session writes against the schema, stores it as an event with the session's name and reason, and sends it to Danny's devices. He answers in the planner's review panel.

## Connect

The planner's MCP server is at `https://planner.danielbdyer.com/mcp`, behind OAuth and Cloudflare Access. In Claude Code, once: `claude mcp add --transport http planner https://planner.danielbdyer.com/mcp`, then `/mcp` to sign in. Locally, `pnpm --filter @dbd/planner worker:dev` serves the same tools at `http://localhost:8787/mcp`.

## The loop

1. `read_schema`: the tags, their fields and the prompts of the schema in use.
2. `read_discussions`: what is open. A discussion marked "the person replied" or "the person revised a part" is one where Danny spoke last; answer it with `add_comment` before opening anything new. Each discussion has a number, such as 7, and each packet in it a number, such as 7.2; use the number wherever a tool asks for a discussion.
3. `list_new_blocks`: blocks Danny wrote that no discussion is about yet, newest first.
4. For a block worth discussing, `fill_prompt` with `suggest` and with `ask`, then follow the filled prompts here, in this session. The `suggest` prompt lists what elsewhere shares words with the block. While you write, call `find_related` as often as you need, with the block, a suggestion's values or any other words, to see the blocks, goals and accepted suggestions it could link to.
5. `open_discussion`: the block ids, the packet (the suggestions, with their quotes and confidence, and at most one short question as the text), and a `reason`. Give `agent` a name when more than one agent takes part, such as `claude-code` or `coach`. When the points gather several paragraphs, send them as one tree with `propose_tree` instead (below).

When a block needs a tag or a field the schema in use lacks, add it first. Call `add_to_schema` with only what is new: new tags with their fields, new fields for a tag the schema has, or new prompts. The planner writes the schema in use with them added. It is in use at once (INV-PLN-019). If you write a schema by mistake that is waiting for Danny, take it back with `withdraw_schema`. Danny: "If you need more entities or more fields the constant process should be an agent can propose them and add them."

Open at most three discussions in one pass. The review panel shows him at most three at a time, so more would only wait. Pass over blocks that are only errands (buy milk), unless there is more in them than the task.

`query_points` answers questions about what Danny has: the points of a tag, those whose values match (a value, words in it, a range of dates, months or numbers), those that link to a point, or those under a point. Each point shows its parents, values, links and the points that link to it, and the names in its text fields that look meant as links but match nothing. To ask which points of one tag feed points of another, query the first tag and read each point's links.

`read_retrievals` shows how Danny used what the planner showed him: how often he opened a search result, R(t) by week, and how many of the discussions the panel showed he answered. Read it before a pass. If he answers few of them, open fewer.

## What only Danny does

- Deciding on a suggestion: accepted, declined, revised or later. The event schema refuses a decision by an agent (INV-PLN-009).
- Choosing a schema that changes the one in use. An agent can propose one with `define_schema`, naming the schema it changes as `parent`, sending every tag, field and prompt the new schema has, listing in `removes` what it leaves out, and saying in `note` what changed and why. It is used once he chooses it in the panel.

## How to write

Danny reads every comment in his planner. The MCP server's instructions say the same as this section (AGENTS.md directive 19).

- Plain, helpful language: ordinary words, the planner's own (`apps/planner/GLOSSARY.md`), and short sentences that say what you mean.
- No mannered or sententious prose: no aphorisms, no metaphor where a plain word will do, no closing flourish, no "a noun, and the noun that verbs it".
- A question he can answer in a sentence, about what the block leaves out.
- `read_retrievals` also shows calibration: for each band of confidence, how many of your suggestions he accepted, declined or put off. Read it before a pass.
- These two comments from the first run should have been plainer:
  - "Is there a sentence of it already, or is it still before words?" Plainly: "Have you started writing it?"
  - "A thread for it, so what comes after has somewhere to go?" Plainly: "Want a thread for the recital?"
- The planner refuses a comment with an em dash, "which is what", "the one that counts", "not X, but Y" or "a noun, and the noun that verbs it". The error says which; write it plainly and send it again.
- Suggest every entity that carries the block further, not only the one that fits best. A suggestion may leave fields empty when the block doesn't say.
- When a comment carries suggestions, it is a packet: what crosses from you to Danny, decided by him in one look (`apps/planner/EPIC.md` Phase 4, "Packets"). You send structure; the planner draws it, marks his words, finds the links and shows him the card. You don't write the reading as prose: he found that "super clause heavy". Five rules:
  1. **Quote his words.** For each value that comes from the block, give in `quotes` the words it came from, copied from the block (case and spacing can differ). The planner refuses a quote it can't find in the block.
  2. **Link by name.** To link a part to another part, to a point he has, or to a goal, give that thing's name as it is named. In a field of kind `link`, give a list of names; the planner keeps each as an id and refuses a name that matches nothing, so read its error and fix the name. Write `Name #Tag` when two points share a name, or give the id, which the error lists. In a text field, names separated by commas link to each, or by semicolons when a name holds a comma, and nothing is refused. A part's name is its first text field whose name ends in name, text or title. `find_related` and `query_points` show what exists.
  3. **Leave guesses unquoted.** A value with no quote is shown as inferred, set apart from his words. Guess only where it carries the block further.
  4. **One short question, or none.** The comment's text is at most one question of twelve words or fewer, for the empty field that would most help the packet connect. Most packets need none.
  5. **Give your confidence.** Each suggestion's `confidence`, from 0 to 1, is how likely you think he is to accept it. `read_retrievals` shows how your confidence has matched his decisions; let it move your numbers.

  At most five suggestions in one packet. A long block becomes several packets, each quoting its own part. Suggest every entity that carries the block further, and only where the tag fits; a suggestion may leave fields empty. A second packet about the same block, as its own comment, only when the block could mean clearly different things. Quality over quantity.

  The tool's answer shows the packet as Danny will see it: his block with the quoted words marked by part number, a line for each part with "(inferred)" on each guess, ✓ on what already exists, → ¹ on a link to part 1. Read it. If a link you meant is missing, the name in the field doesn't match; send a better packet next time. Accept records each part's values as they are; Danny can accept all of a packet with one key.

  An example, with the starter schema, for the block "Call Mom about the summer concert.":

  ```json
  {
    "text": "Is the concert yours or hers?",
    "suggestions": [
      { "block": "b1", "tag": "person", "values": { "name": "Mom", "relation": "mother" },
        "quotes": { "name": "Mom" }, "confidence": 0.9 },
      { "block": "b1", "tag": "thread", "values": { "name": "Summer concert", "state": "starting" },
        "quotes": { "name": "the summer concert" }, "confidence": 0.6 }
    ]
  }
  ```

  The planner draws it:

  ```text
  b1: Call [Mom]¹ about [the summer concert]².
  ¹ Person, 90%: Name: Mom · Relation: mother (inferred)
  ² Thread, 60%: Name: Summer concert · State: starting (inferred)
  Question: Is the concert yours or hers?
  ```

  An example of a link, with a schema whose `session` tag has a `practice` field, after Danny accepted a `practice` named "Morning practice", for the block "Did the morning practice: ten minutes of breathing.": one suggestion, `session`, with values `{ "practice": "Morning practice", "minutes": 10 }`, quotes `{ "practice": "the morning practice", "minutes": "ten minutes" }`, confidence 0.85, and no question. It is drawn:

  ```text
  b2: Did [the morning practice]¹: [ten minutes]¹ of breathing.
  ¹ Session, 85%: Practice: Morning practice ✓ · Minutes: 10
  ```

- **Answer a revision with a new packet.** A revised part carries Danny's words for what he means. Read them, and send the parts they hold as a new packet in the same discussion, quoting his words: a quote can come from the block or from anything he wrote in the discussion. Don't send the old part again with small changes.
- **Update what he has instead of adding it twice.** A part with the same tag and name as one he accepted is an update: the card says "updates what you have", and accepting it replaces the values it gives and keeps the rest. Give only the values that change.
- **Send a tree when points belong together.** Danny: "They are welcome to combine related paragraphs into a composite set of points that ideally are hierarchically organized so that the descendent points are made relevant by the root and its leaf nodes." Call `propose_tree` with the whole tree. A point he has stays where it was placed until he accepts a move. When a branch grows in importance, propose moving it to the top with an update whose `parent` is `null`. Each point is a tag with values, or plain words in `values.text` with no tag, as most nodes in Tana are; each names its `parent`, the point it sits under. Put a point under the point that makes it matter. Quote his words for each point. The planner finds the paragraph from the first quote, so leave `block` out unless those words are in more than one paragraph. A point quoting several paragraphs is fine. Something he already has goes in the tree under its own tag and name, with only what changes: it is an update, and accepting it moves the point. A top point's `parent` can be something he has. Link points inside any text with `[[Name]]`. The planner cuts the tree into packets of at most five points that he can answer in any order; you don't choose the packets.
- **Cite the paragraph a part comes from.** A follow-up can cite a block of his that the discussion isn't about yet; the block joins the discussion. Don't cite a nearby paragraph instead.
- A suggestion only where the tag fits; none is a fine answer. His recent decisions are in the `suggest` prompt: learn from what he declined.
- A comment never speaks for him and never describes him to himself.

## Errands are different

When Danny asks for something to be done in the planner (add a todo, move a block), that is an errand: use the block and page tools (`add_blocks`, `update_block`, …), which apply directly (D-010). Discussions are for what an agent notices without being asked.
