// Tests for sources (source.ts): taking in a text, moving a day's blocks into a source, and telling
// whether an edit left every source as it was.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Block, PlannerDocument } from '../agent/blocks';
import {
  describeSource,
  describeSourceLine,
  keepsSources,
  moveIntoSource,
  sourceHolding,
  sourcesOf,
  takeInText,
  type SourceLine,
} from './source';

const AT = '2026-12-10T19:18:00.000Z';

const counter = () => {
  let next = 0;
  return () => {
    next += 1;
    return `n${String(next)}`;
  };
};

const text = (id: string, words = id): Block => ({ id, type: 'text', text: words });

const planner = (wed: readonly Block[]): PlannerDocument => ({
  week: { id: 'w', start: '2026-12-07', days: { wed, thu: [text('t1')] } },
  lists: [{ id: 'p1', name: 'Reading', kind: 'doc', items: [text('r1')] }],
});

describe('taking in a text', () => {
  it('keeps its paragraphs as a source page and puts one line in the day that opens it', () => {
    const doc = takeInText(
      planner([text('w1')]),
      {
        day: 'wed',
        name: ' Return to work ',
        paragraphs: ['First <one>', 'Second'],
        from: 'author:danny',
        received: AT,
      },
      counter(),
    );
    const [source] = sourcesOf(doc);
    expect(source).toMatchObject({
      name: 'Return to work',
      kind: 'source',
      source: { medium: 'text', received: AT, from: 'author:danny' },
      items: [
        { type: 'text', text: 'First &lt;one&gt;' },
        { type: 'text', text: 'Second' },
      ],
    });
    const wed = doc.week.days?.wed ?? [];
    expect(wed.map((block) => block.id)).toEqual(['w1', 'n4']);
    expect(wed[1]).toEqual({ id: 'n4', type: 'source', text: 'Return to work', page: source?.id });
    expect(doc.week.days?.thu).toEqual([text('t1')]);
  });
});

describe('moving a day’s blocks into a source', () => {
  it('keeps their ids and order, and leaves the line where the first one was', () => {
    const doc = moveIntoSource(
      planner([text('a'), text('b'), text('c'), text('d')]),
      {
        day: 'wed',
        ids: ['c', 'b'],
        name: 'Pasted',
        source: { medium: 'text', received: AT, from: 'author:danny' },
      },
      counter(),
    );
    const wed = doc.week.days?.wed ?? [];
    expect(wed.map((block) => block.type)).toEqual(['text', 'source', 'text']);
    expect(wed.map((block) => block.id)).toEqual(['a', 'n2', 'd']);
    expect(sourcesOf(doc)[0]?.items?.map((block) => block.id)).toEqual(['b', 'c']);
    expect(sourceHolding(doc, 'c')?.name).toBe('Pasted');
    expect(sourceHolding(doc, 'a')).toBeUndefined();
  });

  it('refuses a block that isn’t in the day', () => {
    const move = {
      day: 'wed' as const,
      ids: ['a', 'zzz'],
      name: 'Pasted',
      source: { medium: 'text', received: AT, from: 'author:danny' },
    };
    expect(() => moveIntoSource(planner([text('a')]), move, counter())).toThrow('zzz');
  });

  it('keeps every block of the day exactly once, in order, across the day and the source', () => {
    const days = fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 1, maxLength: 12 });
    fc.assert(
      fc.property(
        days.chain((ids) =>
          fc.tuple(fc.constant(ids), fc.subarray(ids, { minLength: 1 }), fc.boolean()),
        ),
        ([ids, moved, reversed]) => {
          const doc = moveIntoSource(
            planner(ids.map((id) => text(id))),
            {
              day: 'wed',
              ids: reversed ? moved.toReversed() : moved,
              name: 'S',
              source: { medium: 'text', received: AT, from: 'author:danny' },
            },
            counter(),
          );
          const wed = doc.week.days?.wed ?? [];
          const inSource = sourcesOf(doc)[0]?.items?.map((block) => block.id) ?? [];
          const left = wed.filter((block) => block.type !== 'source').map((block) => block.id);
          expect(inSource).toEqual(ids.filter((id) => moved.includes(id)));
          expect(left).toEqual(ids.filter((id) => !moved.includes(id)));
          const line = wed.find((block) => block.type === 'source') as SourceLine | undefined;
          expect(line?.page).toBe(sourcesOf(doc)[0]?.id);
        },
      ),
    );
  });
});

describe('an edit that touches a source', () => {
  it('is told apart from one that leaves every source as it was', () => {
    const before = takeInText(
      planner([]),
      { day: 'wed', name: 'S', paragraphs: ['One'], from: 'author:danny', received: AT },
      counter(),
    );
    const elsewhere: PlannerDocument = {
      ...before,
      week: { ...before.week, intention: 'Rest' },
    };
    const touched: PlannerDocument = {
      ...before,
      lists: (before.lists ?? []).map((page) =>
        page.id === sourcesOf(before)[0]?.id
          ? { ...page, items: [...(page.items ?? []), text('x')] }
          : page,
      ),
    };
    expect(keepsSources(before, elsewhere)).toBe(true);
    expect(keepsSources(before, touched)).toBe(false);
  });
});

describe('what a source says about itself', () => {
  it('names what it is, its parts, when it came and who it came from', () => {
    expect(
      describeSource({ medium: 'text', received: AT, from: 'author:danny' }, 78, 'en-GB', 'UTC'),
    ).toBe('Text · 78 paragraphs · 10 December 2026 · from you');
    expect(
      describeSource({ medium: 'audio', received: AT, from: 'agent:claude' }, 1, 'en-GB', 'UTC'),
    ).toBe('Recording · 1 part · 10 December 2026 · from claude, approved by you');
  });

  it('says less on its line in a day, where the day already says when it came', () => {
    expect(describeSourceLine({ medium: 'text', received: AT, from: 'author:danny' }, 78)).toBe(
      '78 paragraphs · from you',
    );
    expect(describeSourceLine({ medium: 'image', received: AT, from: 'agent:claude' }, 1)).toBe(
      '1 part · from claude, approved by you',
    );
  });
});
