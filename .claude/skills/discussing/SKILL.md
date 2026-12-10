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
2. `read_discussions`: what is open. A discussion marked "the person replied" is one where Danny spoke last; answer it with `add_comment` before opening anything new.
3. `list_new_blocks`: blocks Danny wrote that no discussion is about yet, newest first.
4. For a block worth discussing, `fill_prompt` with `suggest` and with `ask`, then follow the filled prompts here, in this session. The `suggest` prompt lists what elsewhere shares words with the block. While you write, call `find_related` as often as you need, with the block, a suggestion's values or any other words, to see the blocks, goals and accepted suggestions it could link to.
5. `open_discussion`: the block ids, your one reading of the block as the comment, and the suggestions that are its parts. Give a `reason`. Give `agent` a name when more than one agent takes part, such as `claude-code` or `coach`.

Open at most three discussions in one pass. The review panel shows him at most three at a time, so more would only wait. Pass over blocks that are only errands (buy milk), unless there is more in them than the task.

`read_retrievals` shows how Danny used what the planner showed him: how often he opened a search result, R(t) by week, and how many of the discussions the panel showed he answered. Read it before a pass. If he answers few of them, open fewer.

## What only Danny does

- Deciding on a suggestion: accepted, declined or later. The event schema refuses a decision by an agent (INV-PLN-009).
- Choosing the schema in use. An agent can propose one with `define_schema`, naming the schema it changes as `parent` and saying in `note` what changed and why. It is used once he chooses it in the panel.

## How to write

Danny reads every comment in his planner. The MCP server's instructions say the same as this section (AGENTS.md directive 19).

- Plain, helpful language: ordinary words, the planner's own (`apps/planner/GLOSSARY.md`), and short sentences that say what you mean.
- No mannered or sententious prose: no aphorisms, no metaphor where a plain word will do, no closing flourish, no "a noun, and the noun that verbs it".
- A question he can answer in a sentence, about what the block leaves out.
- These two comments from the first run should have been plainer:
  - "Is there a sentence of it already, or is it still before words?" Plainly: "Have you started writing it?"
  - "A thread for it, so what comes after has somewhere to go?" Plainly: "Want a thread for the recital?"
- The planner refuses a comment with an em dash, "which is what", "the one that counts", "not X, but Y" or "a noun, and the noun that verbs it". The error says which; write it plainly and send it again.
- Suggest every entity that carries the block further, not only the one that fits best. A suggestion may leave fields empty when the block doesn't say.
- When a comment carries suggestions, its text is your one reading of the block, written to Danny. Not one interpretation per suggestion: he wants "a single robust agent interpretation" rather than several competing ones. In a few plain sentences:
  - say back what you understood, in his terms rather than the tags' names;
  - say what each entity would record, so he can decide from the reading alone; the panel shows each suggestion's values under it;
  - name a link when the filled prompt's related list, or `find_related`, shows something that fits, and put its name in the field that holds names;
  - ask at most one question, for the empty field that would most help the reading connect.

  One reading is the rule. When a block could mean clearly different things, a second reading as its own comment, saying how it differs, is fine. Quality over quantity.

  Add nothing the block, the values and the related list do not hold. Accept records each part's values as they are. His answer comes as a reply; follow it with a comment whose suggestions carry every value. `read_discussions` shows each suggestion's fields with no value yet.
  - An example, for "Read the chapter on rituals as design. Want to try a morning practice.": "It sounds like this chapter on rituals as design has you wanting to start a morning practice. I'd keep the book as a resource with that idea as its takeaway, and the practice as something to design from it, linked to the jaw tension you've noticed before morning meetings. Which book is it?"
  - Danny's earlier example of saying it back, for one entity: "It sounds like in a meta sense you are wanting to begin a morning practice, so that you can design it. Is that about right?"
  - Not a label such as "Mom, as a person in your planner.", not the values restated, and not "It sounds like…" once for each entity.
- A suggestion only where the tag fits; none is a fine answer. His recent decisions are in the `suggest` prompt: learn from what he declined.
- A comment never speaks for him and never describes him to himself.

## Errands are different

When Danny asks for something to be done in the planner (add a todo, move a block), that is an errand: use the block and page tools (`add_blocks`, `update_block`, …), which apply directly (D-010). Discussions are for what an agent notices without being asked.
