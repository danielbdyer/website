// Tests for the agent API's edits, views and instructions (edits.ts, read.ts, model.ts).

import { describe, expect, it } from 'vitest';
import { applyOps, diff } from '../log/ops';
import { applyEdit, type Edit } from './edits';
import { renderInstructions } from './model';
import { renderView } from './read';

const planner = () => ({
  version: 1,
  week: {
    id: 'w2',
    start: '2026-12-07',
    days: {
      mon: [{ id: 'm1', type: 'todo', text: 'Stretch', done: false, minutes: 20 }],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      weekend: [],
      notes: [],
    },
  },
  archive: [
    {
      id: 'w1',
      start: '2026-11-30',
      days: { mon: [{ id: 'k1', type: 'todo', text: 'Old task', done: true }] },
    },
  ],
  lists: [
    { id: 'p1', name: 'Reading', kind: 'doc', items: [{ id: 'r1', type: 'text', text: 'Gilead' }] },
    { id: 'p2', name: 'Diary', kind: 'journal', items: [], entries: [] },
    {
      id: 'p3',
      name: 'Projects',
      kind: 'board',
      items: [],
      columns: [{ id: 'c1', name: 'Doing', blocks: [] }],
    },
  ],
  folders: [],
  routines: [],
  settings: { theme: 'paper' },
});

type Doc = ReturnType<typeof planner>;
type Blocks = readonly {
  readonly id: string;
  readonly text?: string;
  readonly children?: Blocks;
}[];

interface TestPage {
  readonly items: Blocks;
  readonly goals?: boolean;
  readonly kind?: string;
  readonly entries?: readonly { readonly date: string; readonly blocks: Blocks }[];
  readonly columns?: readonly { readonly blocks: Blocks }[];
  readonly schedule?: Readonly<Record<string, Blocks>>;
}

/** Returns an id generator that yields new1, new2, ... */
const sequentialIds = () => {
  const ids = Array.from({ length: 30 }, (_, index) => `new${String(index + 1)}`);
  return () => ids.shift() ?? 'exhausted';
};

/** Applies edits in order with one id generator, as the server does. */
const applyAll = (doc: unknown, edits: readonly Edit[], newId = sequentialIds()) =>
  edits.reduce<{ document: unknown; summaries: readonly string[] }>(
    (state, edit) => {
      const { document, summary } = applyEdit(state.document, edit, newId);
      return { document, summaries: [...state.summaries, summary] };
    },
    { document: doc, summaries: [] },
  );

const pageNamed = (document: unknown, name: string) =>
  (document as Doc).lists.find((page) => page.name === name) as unknown as TestPage;

const addTherapyGoal: Edit = { kind: 'add-goal', page: 'Health', name: 'Physical therapy' };

const addBlocks = (...blocks: Extract<Edit, { kind: 'add-blocks' }>['blocks']): Edit => ({
  kind: 'add-blocks',
  blocks,
});

describe('goals', () => {
  it('creates a goals page for a new goal and does not duplicate an existing goal', () => {
    const { document, summaries } = applyAll(planner(), [addTherapyGoal, addTherapyGoal]);
    expect(pageNamed(document, 'Health')).toMatchObject({ kind: 'doc', goals: true });
    expect(pageNamed(document, 'Health').items).toEqual([
      { id: 'new1', type: 'goal', text: 'Physical therapy', children: [] },
    ]);
    expect(summaries[1]).toContain('already exists on Health');
  });

  it('adds a block to a day with a goal link as a single insert op', () => {
    const newId = sequentialIds();
    const before = applyAll(planner(), [addTherapyGoal], newId).document;
    const { document } = applyAll(
      before,
      [addBlocks({ text: 'Ankle circles', day: 'thu', goal: 'physical therapy' })],
      newId,
    );
    const ops = diff(before, document);
    expect(ops).toEqual([
      {
        op: 'insert',
        path: ['week', 'days', 'thu'],
        id: 'new3',
        after: null,
        value: { id: 'new3', type: 'todo', text: 'Ankle circles', done: false, goalId: 'new1' },
      },
    ]);
    expect(applyOps(before, ops)).toEqual(document);
  });

  it('adds a block with a goal and no target to the goal’s children', () => {
    const { document } = applyAll(planner(), [
      addTherapyGoal,
      addBlocks({ text: 'Ask about weight bearing', goal: 'Physical therapy' }),
    ]);
    expect(pageNamed(document, 'Health').items[0]?.children).toEqual([
      { id: 'new3', type: 'todo', text: 'Ask about weight bearing', done: false, goalId: 'new1' },
    ]);
  });

  it('rejects an ambiguous goal name and accepts "name · page"', () => {
    const { document } = applyAll(planner(), [
      addTherapyGoal,
      { kind: 'add-goal', page: 'Work', name: 'Physical therapy' },
    ]);
    const add = (goal: string) => addBlocks({ text: 'x', goal, day: 'fri' });
    expect(() => applyEdit(document, add('Physical therapy'), sequentialIds())).toThrow(
      '"Physical therapy · Health", "Physical therapy · Work"',
    );
    expect(() =>
      applyEdit(document, add('Physical therapy · Work'), sequentialIds()),
    ).not.toThrow();
  });

  it('keeps the id and goal link when moving a block from a goal onto a day', () => {
    const { document } = applyAll(planner(), [
      addTherapyGoal,
      addBlocks({ text: 'Book the X-ray', goal: 'Physical therapy' }),
      { kind: 'move-block', id: 'new3', day: 'wed' },
    ]);
    expect((document as Doc).week.days.wed).toEqual([
      { id: 'new3', type: 'todo', text: 'Book the X-ray', done: false, goalId: 'new1' },
    ]);
    expect(pageNamed(document, 'Health').items[0]?.children).toEqual([]);
  });

  it('unlinks a goal with null and rejects an unknown goal', () => {
    const { document } = applyAll(planner(), [
      addTherapyGoal,
      { kind: 'update-block', id: 'm1', goal: 'Physical therapy' },
      { kind: 'update-block', id: 'm1', goal: null },
    ]);
    expect((document as Doc).week.days.mon[0]).not.toHaveProperty('goalId');
    expect(() =>
      applyEdit(planner(), addBlocks({ text: 'x', goal: 'Nope' }), sequentialIds()),
    ).toThrow('No goal named "Nope"');
  });
});

describe('adding blocks', () => {
  it('creates a journal entry for a new date, keeping entries newest first', () => {
    const { document } = applyAll(planner(), [
      addBlocks({ text: 'Slept well', type: 'text', page: 'Diary', entry: '2026-12-08' }),
      addBlocks({ text: 'Rain', type: 'text', page: 'Diary', entry: '2026-12-09' }),
    ]);
    const entries = pageNamed(document, 'Diary').entries ?? [];
    expect(entries.map((entry) => entry.date)).toEqual(['2026-12-09', '2026-12-08']);
    expect(entries[1]?.blocks).toEqual([{ id: 'new2', type: 'text', text: 'Slept well' }]);
  });

  it('adds to a board column, a scheduled date, and a parent block', () => {
    const { document } = applyAll(planner(), [
      addBlocks({ text: 'Rewrite the essay', page: 'Projects', column: 'doing' }),
      addBlocks({ text: 'Library', page: 'Reading', date: '2026-12-12' }),
      addBlocks({ text: 'Chapter one', type: 'bullet', parent: 'r1' }),
    ]);
    expect(pageNamed(document, 'Projects').columns?.[0]?.blocks).toHaveLength(1);
    expect(pageNamed(document, 'Reading').schedule?.['2026-12-12']).toHaveLength(1);
    expect(pageNamed(document, 'Reading').items[0]?.children).toEqual([
      { id: 'new3', type: 'bullet', text: 'Chapter one' },
    ]);
  });

  it('positions with first and after, and rejects more than one target', () => {
    const { document } = applyAll(planner(), [
      addBlocks({ text: 'Second', day: 'mon', after: 'm1' }),
      addBlocks({ text: 'First', day: 'mon', first: true }),
    ]);
    expect((document as Doc).week.days.mon.map((block) => block.id)).toEqual([
      'new2',
      'm1',
      'new1',
    ]);
    expect(() =>
      applyEdit(planner(), addBlocks({ text: 'x', day: 'mon', page: 'Reading' }), sequentialIds()),
    ).toThrow('Give only one of day, page or parent.');
  });

  it('escapes HTML in agent text', () => {
    const { document } = applyAll(planner(), [
      addBlocks({ text: '<b>Call</b> A & B', day: 'notes', type: 'bullet' }),
    ]);
    expect((document as Doc).week.days.notes).toEqual([
      { id: 'new1', type: 'bullet', text: '&lt;b&gt;Call&lt;/b&gt; A &amp; B' },
    ]);
  });
});

describe('editing', () => {
  it('updates text and done, preserving fields it does not name', () => {
    const { document, summaries } = applyAll(planner(), [
      { kind: 'update-block', id: 'm1', done: true, text: 'Stretch twice' },
    ]);
    expect((document as Doc).week.days.mon).toEqual([
      { id: 'm1', type: 'todo', text: 'Stretch twice', done: true, minutes: 20 },
    ]);
    expect((document as Doc).settings).toEqual({ theme: 'paper' });
    expect(summaries[0]).toBe('Updated "Stretch twice" (m1).');
  });

  it('edits archived weeks, removes blocks anywhere, and rejects an unknown id', () => {
    const { document } = applyAll(planner(), [
      { kind: 'update-block', id: 'k1', text: 'Old task, done' },
      { kind: 'remove-block', id: 'r1' },
    ]);
    expect((document as Doc).archive[0]?.days.mon[0]?.text).toBe('Old task, done');
    expect(pageNamed(document, 'Reading').items).toEqual([]);
    expect(() =>
      applyEdit(planner(), { kind: 'remove-block', id: 'missing' }, sequentialIds()),
    ).toThrow('No block has id missing.');
  });

  it('rejects moving a block under its own child', () => {
    const { document } = applyAll(planner(), [addBlocks({ text: 'Child', parent: 'r1' })]);
    expect(() =>
      applyEdit(document, { kind: 'move-block', id: 'r1', parent: 'new1' }, sequentialIds()),
    ).toThrow('cannot be moved under itself');
  });

  it('creates and renames pages and sets the week’s intention', () => {
    const { document } = applyAll(planner(), [
      { kind: 'add-page', name: 'Garden', pageKind: 'board' },
      { kind: 'rename-page', page: 'Garden', name: 'Yard' },
      { kind: 'set-intention', text: 'Rest, and walk a little' },
    ]);
    expect(pageNamed(document, 'Yard').columns).toHaveLength(3);
    expect((document as { week: { intention?: string } }).week.intention).toBe(
      'Rest, and walk a little',
    );
    expect(() => applyEdit(document, { kind: 'add-page', name: 'yard' }, sequentialIds())).toThrow(
      'already exists',
    );
  });
});

describe('a source', () => {
  it('refuses any edit to its blocks, and lets edits elsewhere and renaming it through', () => {
    const source = {
      id: 's1',
      name: 'Return to work',
      kind: 'source',
      source: { medium: 'text', received: '2026-12-10T19:18:00.000Z', from: 'author:danny' },
      items: [{ id: 'q1', type: 'text', text: 'As it came' }],
    };
    const base = planner();
    const withSource = { ...base, lists: [...base.lists, source] };
    const refused: readonly Edit[] = [
      { kind: 'update-block', id: 'q1', text: 'Changed' },
      { kind: 'remove-block', id: 'q1' },
      { kind: 'move-block', id: 'q1', day: 'mon' },
      { kind: 'move-block', id: 'm1', parent: 'q1' },
      addBlocks({ text: 'More', page: 'Return to work' }),
      addBlocks({ text: 'Under', parent: 'q1' }),
    ];
    refused.forEach((edit) => {
      expect(() => applyEdit(withSource, edit, sequentialIds())).toThrow(
        'A source keeps its words',
      );
    });
    const { document } = applyAll(withSource, [
      { kind: 'update-block', id: 'm1', text: 'Stretch' },
      { kind: 'rename-page', page: 'Return to work', name: 'Back to work' },
    ]);
    expect(pageNamed(document, 'Back to work').items).toEqual(source.items);
  });
});

describe('views', () => {
  const withGoal = () =>
    applyAll(planner(), [
      addTherapyGoal,
      addBlocks({ text: 'Ankle circles', day: 'thu', goal: 'Physical therapy' }),
    ]).document;

  it('renders the overview with ids, goal links, estimates and archived weeks', () => {
    const overview = renderView(withGoal(), { kind: 'overview' });
    expect(overview).toContain('# Week of 2026-12-07');
    expect(overview).toContain('## Thursday (thu) 2026-12-10');
    expect(overview).toContain('- [ ] Ankle circles (new3) · goal: Physical therapy');
    expect(overview).toContain('- [ ] Stretch (m1) · 20 min');
    expect(overview).toContain('- Goal: Physical therapy (new1)');
    expect(overview).toContain('- Reading (p1) · doc · 1 blocks');
    expect(overview).toContain('# Archived weeks\n2026-11-30');
  });

  it('renders a page, an archived week, and search results', () => {
    expect(renderView(withGoal(), { kind: 'page', page: 'projects' })).toContain(
      '## Column Doing (c1)',
    );
    expect(renderView(withGoal(), { kind: 'week', start: '2026-11-30' })).toContain(
      '[x] Old task (k1)',
    );
    expect(renderView(withGoal(), { kind: 'search', query: 'ankle' })).toBe(
      '- [ ] Ankle circles (new3) · goal: Physical therapy · in Thursday',
    );
    expect(renderView(withGoal(), { kind: 'week', start: '2020-01-06' })).toContain('2026-11-30');
  });
});

describe('instructions', () => {
  it('describe the model and nothing about the person', () => {
    const instructions = renderInstructions();
    expect(instructions).toContain('goal: A block of type goal');
    expect(instructions).not.toMatch(/danny|leg/i);
  });

  it('ask for plain, helpful language in everything an agent writes', () => {
    const instructions = renderInstructions();
    expect(instructions).toContain('Write it in plain, helpful language');
    expect(instructions).toContain('Avoid mannered or sententious prose.');
  });
});
