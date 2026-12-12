// Tests for the views an agent reads (read.ts) and the prompts it fills (prompts.ts).

import { describe, expect, it } from 'vitest';
import { provenanceOf } from '../fabric/provenance';
import {
  discussionCommentedEvent,
  discussionDecidedEvent,
  discussionOpenedEvent,
  seededEvent,
} from '../log/events';
import { project } from '../log/project';
import { discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';
import { fillTemplate, unknownVariables, variablesIn } from './prompts';
import { renderDiscussions, renderNewBlocks, renderPrompt, renderSchema } from './read';

const opening = discussionOpening(
  planner(),
  EMPTY_DISCUSSIONS,
  {
    blocks: ['b1'],
    text: 'Who is the call for?',
    suggestions: [
      {
        block: 'b1',
        tag: 'person',
        values: { name: 'Mom' },
        confidence: 0.9,
      },
    ],
  },
  newId,
);
const suggestion = opening.comment.suggestions[0]?.id ?? '';
const log = logOf([
  seededEvent(PERSON, december(8), planner()),
  discussionOpenedEvent(AGENT, december(10), opening),
  discussionDecidedEvent(PERSON, december(10, 12), opening.discussion, suggestion, 'accepted'),
]);
const { discussions, document } = project(log);

describe('prompt templates', () => {
  it('finds the variables a template uses and the ones it may not', () => {
    expect(variablesIn('{block} in {place}, {mood}')).toEqual(['block', 'place', 'mood']);
    expect(unknownVariables('{block} in {place}, {mood}')).toEqual(['mood']);
  });

  it('fills known variables and leaves other braces as written', () => {
    const values = {
      block: 'B',
      place: 'P',
      children: '',
      intention: '',
      week: '',
      tags: '',
      decisions: '',
      related: '',
    };
    expect(fillTemplate('{block} in {place}, {mood}', values)).toBe('B in P, {mood}');
  });

  it('fills the starter schema’s prompt from what is around the block', () => {
    const text = renderPrompt(document, discussions, { prompt: 'suggest', block: 'b1' });
    expect(text).toContain('Block, in Monday:\nCall Mom about the cello');
    expect(text).toContain('- after lunch');
    expect(text).toContain("The week's intention: Slow mornings");
    expect(text).toContain(
      [
        'person: Someone the block is about or involves.',
        '  - name (text): Their name.',
        '  - relation (text): Who they are to the person.',
      ].join('\n'),
    );
    expect(text).toContain('accepted person (name: Mom) for "Call Mom about the cello"');
    expect(text).toContain('Elsewhere in the planner, sharing words with this block:\n(none)');
  });

  it('names the prompts a schema has when asked for another', () => {
    expect(() => renderPrompt(document, discussions, { prompt: 'dream', block: 'b1' })).toThrow(
      /no prompt dream. Its prompts: suggest, ask/,
    );
  });
});

describe('the views', () => {
  it('shows the schema in use, its prompts in full, and no other schemas', () => {
    const text = renderSchema(discussions);
    expect(text).toContain('Schema in use: v0');
    expect(text).toContain('thread: Something ongoing');
    expect(text).toContain('state (one of starting, alive, settling)');
    expect(text).toContain(
      'ask: Ask one question about a block. Variables: place, block, children, week.\n  Template:\n    Block, in {place}:\n    {block}\n',
    );
    expect(text).toContain('# Other schemas\n(none)');
  });

  it('shows a discussion with its decision', () => {
    const text = renderDiscussions(discussions, [], december(11), false);
    expect(text).toContain(
      `## Discussion 1 · id ${opening.discussion} · schema v0 · the person decided`,
    );
    expect(text).toContain('About b1: "Call Mom about the cello"');
    expect(text).toContain('- agent:claude, 2026-12-10, packet 1.1: Who is the call for?');
    expect(text).toContain('  b1: Call Mom about the cello');
    expect(text).toContain(
      `  ¹ Person, 90%: Name: Mom (inferred) · suggestion ${suggestion} for b1 · accepted on 2026-12-10 · no value yet: relation`,
    );
    expect(renderDiscussions(discussions, [], december(30), false)).toMatch(/last fourteen days/);
  });

  it('shows that the person replied, even while a suggestion is still open', () => {
    const reply = { id: 'c-reply', text: 'For her recital.', suggestions: [] };
    const replied = project(
      logOf([
        seededEvent(PERSON, december(8), planner()),
        discussionOpenedEvent(AGENT, december(10), opening),
        discussionCommentedEvent(PERSON, december(10, 12), opening.discussion, reply),
      ]),
    ).discussions;
    const text = renderDiscussions(replied, [], december(11), false);
    expect(text).toContain(
      `## Discussion 1 · id ${opening.discussion} · schema v0 · the person replied`,
    );
    expect(text).toContain('no decision yet');
  });

  it('lists the blocks the person wrote that no discussion is about, without b1', () => {
    const text = renderNewBlocks(document, provenanceOf(log), discussions);
    expect(text).toContain('b2 · Tuesday · 2026-12-08: Noticed my jaw tighten in the standup');
    expect(text).toContain('r1 · Reading · 2026-12-08: Gilead');
    expect(text).not.toContain('b1 ·');
  });
});
