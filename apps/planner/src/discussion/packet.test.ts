// Tests for drawing a packet (packet.ts). Property tests check that a quote's words are in its block
// (INV-PLN-018).

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { discussionDecidedEvent, discussionOpenedEvent, seededEvent } from '../log/events';
import { project } from '../log/project';
import { discussionOpening } from './check';
import { AGENT, december, logOf, newId, PERSON, planner } from './fixtures';
import { EMPTY_DISCUSSIONS } from './fold';
import {
  drawPacket,
  findQuote,
  goalNames,
  isSameEntity,
  knownNames,
  nameOf,
  renderPacket,
  type KnownName,
} from './packet';
import type { Field, Schema, Suggestion } from './types';

const text = (name: string): Field => ({ name, description: '', kind: 'text' });

const SCHEMA: Schema = {
  id: 's1',
  parent: null,
  note: '',
  prompts: [],
  tags: [
    { name: 'person', description: '', fields: [text('Name'), text('Relationship')] },
    { name: 'practice', description: '', fields: [text('name')] },
    {
      name: 'session',
      description: '',
      fields: [
        text('practice'),
        { name: 'minutes', description: '', kind: 'number' },
        text('with'),
      ],
    },
  ],
};

const part = (id: string, tag: string, values: Suggestion['values'], more = {}): Suggestion => ({
  id,
  block: 'b2',
  tag,
  values,
  confidence: 0.8,
  ...more,
});

const SESSION_BLOCK = { block: 'b2', quote: 'Did the morning practice: ten minutes of breathing.' };
const MORNING: KnownName = { name: 'morning  Practice', tag: 'practice', suggestion: 's0' };

describe('finding a quote', () => {
  it('ignores case and spacing, and matches either kind of apostrophe', () => {
    expect(findQuote('Call Mom about the cello', 'MOM  about')).toEqual([5, 14]);
    expect(findQuote('Don’t stop now', "don't stop")).toEqual([0, 10]);
    expect(findQuote('Pay $5 (cash).', '$5 (cash).')).toEqual([4, 14]);
  });

  it('finds nothing for words not in the text, or no words', () => {
    expect(findQuote('Call Mom about the cello', 'call Dad')).toBeUndefined();
    expect(findQuote('Call Mom', '   ')).toBeUndefined();
  });
});

describe('a part’s name', () => {
  it('is its first text field ending in name, text or title that has a value', () => {
    const tag = {
      name: 'place',
      description: '',
      fields: [text('Notes'), text('Title'), text('PlaceName')],
    };
    expect(nameOf(tag, { Notes: 'by the water', PlaceName: ' Lake ' })).toBe('Lake');
    expect(nameOf(tag, { Notes: 'by the water' })).toBeUndefined();
    expect(nameOf(undefined, { name: 'Lake' })).toBeUndefined();
  });
});

describe('drawing a packet', () => {
  it('marks the quoted words, sets guesses apart and links a value to what exists', () => {
    const session = part(
      'x1',
      'session',
      { minutes: 10, practice: 'Morning practice' },
      { quotes: { practice: 'the morning practice', minutes: 'ten minutes' }, confidence: 0.85 },
    );
    const drawing = drawPacket([SESSION_BLOCK], SCHEMA, { text: '', suggestions: [session] }, [
      MORNING,
    ]);
    expect(renderPacket(drawing)).toEqual([
      'b2: Did [the morning practice]¹: [ten minutes]¹ of breathing.',
      '¹ Session, 85%: Practice: Morning practice ✓ · Minutes: 10',
    ]);
    const linksOf = (field: string) =>
      drawing.parts[0]?.values.find((value) => value.field === field)?.links;
    expect(linksOf('practice')).toEqual([{ kind: 'known', known: MORNING }]);
    expect(linksOf('minutes')).toEqual([]);
  });

  it('links parts to one another first, reads commas as several names, and shows a duplicate', () => {
    const mom: KnownName = { name: 'Mom', tag: 'person', suggestion: 's9' };
    const suggestions = [
      part('x1', 'person', { Name: 'Sam' }),
      part('x2', 'session', { practice: 'Morning practice', with: 'Sam, Mom' }),
      part('x3', 'practice', { name: 'Morning practice' }),
    ];
    const drawing = drawPacket([SESSION_BLOCK], SCHEMA, { text: 'Who is Sam?', suggestions }, [
      MORNING,
      mom,
    ]);
    expect(drawing.parts[1]?.values.map(({ field, links }) => [field, links])).toEqual([
      ['practice', [{ kind: 'part', number: 3 }]],
      [
        'with',
        [
          { kind: 'part', number: 1 },
          { kind: 'known', known: mom },
        ],
      ],
    ]);
    expect(drawing.parts[2]?.existing).toEqual(MORNING);
    expect(drawing.parts[2]?.values[0]?.links).toEqual([]);
    expect(drawing.question).toBe('Who is Sam?');
    expect(renderPacket(drawing).slice(1)).toEqual([
      '¹ Person, 80%: Name: Sam (inferred)',
      '² Session, 80%: Practice: Morning practice → ³ (inferred) · With: Sam, Mom → ¹ ✓ (inferred)',
      '³ Practice, 80%, updates what you have ✓: Name: Morning practice (inferred)',
    ]);
  });

  it('reads semicolons as the only separator when a value has one, so a name can hold a comma', () => {
    const fear: KnownName = {
      name: 'The worst case might happen, so I stay on guard',
      tag: 'belief',
      suggestion: 's8',
    };
    const mom: KnownName = { name: 'Mom', tag: 'person', suggestion: 's9' };
    const suggestions = [
      part('x1', 'session', {
        practice: 'Morning practice',
        with: 'Mom; the worst case might happen, so I stay on guard',
      }),
    ];
    const drawing = drawPacket([SESSION_BLOCK], SCHEMA, { text: '', suggestions }, [fear, mom]);
    expect(drawing.parts[0]?.values.find(({ field }) => field === 'with')?.links).toEqual([
      { kind: 'known', known: mom },
      { kind: 'known', known: fear },
    ]);
  });

  it('marks words two parts quote with both numbers', () => {
    const anchor = { block: 'b2', quote: 'Call Mom about the cello' };
    const suggestions = [
      part('x1', 'person', { Name: 'Mom' }, { quotes: { Name: 'Call Mom' } }),
      part('x2', 'practice', { name: 'Cello' }, { quotes: { name: 'Mom about the cello' } }),
    ];
    const [line] = renderPacket(drawPacket([anchor], SCHEMA, { text: '', suggestions }, []));
    expect(line).toBe('b2: [Call ]¹[Mom]¹²[ about the cello]²');
  });

  it('knows the names of accepted suggestions and of goals', () => {
    const opening = discussionOpening(
      planner(),
      EMPTY_DISCUSSIONS,
      {
        blocks: ['b1'],
        text: '',
        suggestions: [{ block: 'b1', tag: 'person', values: { name: 'Mom' }, confidence: 0.9 }],
      },
      newId,
    );
    const accepted = opening.comment.suggestions[0]?.id ?? '';
    const state = project(
      logOf([
        seededEvent(PERSON, december(8), planner()),
        discussionOpenedEvent(AGENT, december(10), opening),
        discussionDecidedEvent(PERSON, december(10, 12), opening.discussion, accepted, 'accepted'),
      ]),
    ).discussions;
    const goals = {
      ...planner(),
      lists: [
        {
          id: 'g',
          name: 'Goals',
          kind: 'doc',
          items: [{ id: 'g1', type: 'goal', text: 'Run far' }],
        },
      ],
    };
    expect(goalNames(goals)).toEqual([{ id: 'g1', name: 'Run far' }]);
    expect(knownNames(state, goalNames(goals))).toEqual([
      { name: 'Mom', tag: 'person', suggestion: accepted },
      { name: 'Run far', tag: undefined, suggestion: undefined, goal: 'g1' },
    ]);
  });
});

const blockWord = fc.stringMatching(/^[a-m’'.,?$()]{1,6}$/).filter((word) => /[a-m]/.test(word));

const withBlockText = (blockText: string) => {
  const document = planner();
  const days = { ...document.week.days, tue: [{ id: 'b2', type: 'text', text: blockText }] };
  return { ...document, week: { ...document.week, days } };
};

const openWithQuote = (blockText: string, quote: string) =>
  discussionOpening(
    withBlockText(blockText),
    EMPTY_DISCUSSIONS,
    {
      blocks: ['b2'],
      text: '',
      suggestions: [
        {
          block: 'b2',
          tag: 'noticing',
          values: { about: 'body' },
          quotes: { about: quote },
          confidence: 0.5,
        },
      ],
    },
    newId,
  );

const loose = (words: string): string =>
  words.replaceAll('’', "'").replaceAll(/\s+/g, ' ').trim().toLowerCase();

describe('a quote’s words are in its block (INV-PLN-018)', () => {
  it('takes any run of the block’s words, however cased and spaced, and marks those words', () => {
    const blockAndRun = fc
      .array(blockWord, { minLength: 1, maxLength: 12 })
      .chain((words) =>
        fc
          .tuple(fc.nat(words.length - 1), fc.nat(words.length - 1))
          .map(([a, b]) => [words, words.slice(Math.min(a, b), Math.max(a, b) + 1)] as const),
      );
    fc.assert(
      fc.property(blockAndRun, fc.boolean(), ([words, run], upper) => {
        const blockText = words.join(' ');
        const quote = run.join('   ');
        const opening = openWithQuote(blockText, upper ? quote.toUpperCase() : quote);
        const drawing = drawPacket(opening.anchors, undefined, opening.comment, []);
        const spans = drawing.blocks[0]?.spans ?? [];
        expect(spans.map((span) => span.text).join('')).toBe(opening.anchors[0]?.quote);
        const marked = spans.flatMap((span) => (span.parts.length > 0 ? [span.text] : []));
        expect(loose(marked.join(''))).toBe(loose(run.join(' ')));
      }),
      { numRuns: 200 },
    );
  });

  it('refuses a quote with a word the block does not hold', () => {
    const stranger = fc.stringMatching(/^[n-z]{2,6}$/);
    fc.assert(
      fc.property(fc.array(blockWord, { minLength: 1, maxLength: 8 }), stranger, (words, other) => {
        expect(() => openWithQuote(words.join(' '), `${words[0] ?? ''} ${other}`)).toThrow(
          /is not in block b2/,
        );
      }),
      { numRuns: 100 },
    );
  });
});

describe('names', () => {
  it('are the same across case, spacing and curly or straight quotes', () => {
    expect(
      isSameEntity(
        { name: 'Reflection isn’t  beholden to the backlog', tag: 'Principle' },
        { name: "reflection isn't beholden to the backlog", tag: 'Principle' },
      ),
    ).toBe(true);
    expect(
      isSameEntity({ name: '“Enough”', tag: undefined }, { name: '"enough"', tag: undefined }),
    ).toBe(true);
    expect(
      isSameEntity({ name: 'Enough', tag: undefined }, { name: 'Enoughs', tag: undefined }),
    ).toBe(false);
  });
});

describe('points', () => {
  const anchors = [
    { block: 'b2', quote: 'Did the morning practice: ten minutes of breathing.' },
    { block: 'b3', quote: 'Breathing helps with Mom.' },
  ];

  it('draws a plain point by its words, indented under its parent, and links [[names]] in text', () => {
    const suggestions = [
      part(
        'p1',
        'practice',
        { name: 'Morning practice' },
        { quotes: { name: 'morning practice' } },
      ),
      {
        id: 'p2',
        block: 'b2',
        values: { text: 'Ten minutes of [[Breathing]]' },
        parent: 'Morning practice',
        confidence: 0.7,
      },
      {
        id: 'p3',
        block: 'b2',
        values: { text: 'Breathing' },
        parent: 'Morning practice',
        confidence: 0.6,
      },
      part(
        'p4',
        'person',
        { Name: 'Mom', Relationship: 'helped by [[Breathing]]' },
        { parent: 'Morning practice' },
      ),
    ];
    const drawing = drawPacket(anchors, SCHEMA, { text: '', suggestions }, []);
    expect(renderPacket(drawing)).toEqual([
      'b2: Did the [morning practice]¹: ten minutes of breathing.',
      '¹ Practice, 80%: Name: Morning practice',
      '  ² Point, 70%, under ¹: Ten minutes of [[Breathing]] → ³ (inferred)',
      '  ³ Point, 60%, under ¹: Breathing (inferred)',
      '  ⁴ Person, 80%, under ¹: Name: Mom (inferred) · Relationship: helped by [[Breathing]] → ³ (inferred)',
    ]);
  });

  it('marks a quote in the block that holds it, and draws only the blocks a packet cites', () => {
    const suggestions = [part('p1', 'person', { Name: 'Mom' }, { quotes: { Name: 'Mom' } })];
    const drawing = drawPacket(anchors, SCHEMA, { text: '', suggestions }, []);
    expect(renderPacket(drawing)).toEqual([
      'b2: Did the morning practice: ten minutes of breathing.',
      'b3: Breathing helps with [Mom]¹.',
      '¹ Person, 80%: Name: Mom',
    ]);
  });

  it('shows a parent the person has with ✓, and one in an earlier packet by its name', () => {
    const suggestions = [
      {
        id: 'p1',
        block: 'b2',
        values: { text: 'Ten minutes' },
        parent: 'morning practice',
        confidence: 0.7,
      },
      {
        id: 'p2',
        block: 'b2',
        values: { text: 'Slowly' },
        parent: 'Evening practice',
        confidence: 0.7,
      },
    ];
    const drawing = drawPacket(anchors, SCHEMA, { text: '', suggestions }, [MORNING]);
    expect(renderPacket(drawing).slice(1)).toEqual([
      '¹ Point, 70%, under morning  Practice ✓: Ten minutes (inferred)',
      '² Point, 70%, under Evening practice: Slowly (inferred)',
    ]);
  });

  it('marks a plain point with the name of one the person has as an update to it', () => {
    const plainWalk: KnownName = { name: 'Walks', tag: undefined, suggestion: 's9' };
    const goal: KnownName = { name: 'Run far', tag: undefined, suggestion: undefined };
    const suggestions = [
      part('p1', 'practice', { name: 'Walks' }),
      { id: 'p2', block: 'b2', values: { text: 'Run far' }, confidence: 0.7 },
    ];
    const [walks, run] = drawPacket(anchors, SCHEMA, { text: '', suggestions }, [
      plainWalk,
      goal,
    ]).parts;
    expect(walks?.existing).toBe(plainWalk);
    expect(run?.existing).toBeUndefined();
  });
});
