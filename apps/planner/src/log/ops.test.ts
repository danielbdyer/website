import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyOps, deepEqual, diff } from './ops';

/** A block, the planner's unit: ids drawn from a small pool so lists share and move items. */
const block = fc.record(
  {
    id: fc.constantFrom('a', 'b', 'c', 'd', 'e'),
    text: fc.string({ maxLength: 6 }),
    done: fc.boolean(),
    minutes: fc.integer({ min: 0, max: 90 }),
  },
  { requiredKeys: ['id', 'text'] },
);
const blocks = fc.uniqueArray(block, { selector: (b) => b.id, maxLength: 5 });

/** A small planner-shaped document: days of blocks, a list of pages, settings, scalars. */
const doc = fc.record(
  {
    version: fc.constant(1),
    updatedAt: fc.integer(),
    week: fc.record({ mon: blocks, tue: blocks, notes: blocks }),
    lists: fc.uniqueArray(
      fc.record({ id: fc.constantFrom('p', 'q', 'r'), title: fc.string(), items: blocks }),
      {
        selector: (l) => l.id,
        maxLength: 3,
      },
    ),
    settings: fc.record(
      { theme: fc.constantFrom('light', 'dark'), tags: fc.array(fc.string(), { maxLength: 3 }) },
      {
        requiredKeys: [],
      },
    ),
  },
  { requiredKeys: ['version', 'week'] },
);

describe('diff and apply', () => {
  it('rebuilds the next document from the previous one and the difference', () => {
    fc.assert(
      fc.property(doc, doc, (prev, next) => {
        expect(deepEqual(applyOps(prev, diff(prev, next)), next)).toBe(true);
      }),
      { numRuns: 500 },
    );
  });

  it('finds no difference between a document and itself, or a copy of it', () => {
    fc.assert(
      fc.property(doc, (d) => {
        expect(diff(d, d)).toEqual([]);
        expect(diff(d, structuredClone(d))).toEqual([]);
      }),
    );
  });

  it('applies the same operations twice to the same end (replaying a suffix is safe)', () => {
    fc.assert(
      fc.property(doc, doc, (prev, next) => {
        const ops = diff(prev, next);
        expect(deepEqual(applyOps(applyOps(prev, ops), ops), next)).toBe(true);
      }),
    );
  });

  it('costs the size of the change: one keystroke is two operations', () => {
    const prev = {
      updatedAt: 1,
      week: { mon: [{ id: 'a', text: 'Morning page' }], tue: [] },
      archive: [],
    };
    const next = {
      ...prev,
      updatedAt: 2,
      week: { ...prev.week, mon: [{ id: 'a', text: 'Morning pages' }] },
    };
    expect(diff(prev, next)).toEqual([
      { op: 'set', path: ['updatedAt'], value: 2 },
      { op: 'set', path: ['week', 'mon', { id: 'a' }, 'text'], value: 'Morning pages' },
    ]);
  });

  it('lands an edit on its block by id, even after the block has moved', () => {
    const before = {
      mon: [
        { id: 'a', text: 'one' },
        { id: 'b', text: 'two' },
      ],
    };
    const edit = diff(before, {
      mon: [
        { id: 'a', text: 'one' },
        { id: 'b', text: 'TWO' },
      ],
    });
    const moved = {
      mon: [
        { id: 'b', text: 'two' },
        { id: 'a', text: 'one' },
      ],
    };
    expect(applyOps(moved, edit)).toEqual({
      mon: [
        { id: 'b', text: 'TWO' },
        { id: 'a', text: 'one' },
      ],
    });
  });

  it('lets an edit to a block removed meanwhile change nothing', () => {
    const edit = diff({ mon: [{ id: 'a', text: 'one' }] }, { mon: [{ id: 'a', text: 'uno' }] });
    expect(applyOps({ mon: [] }, edit)).toEqual({ mon: [] });
  });

  it('keeps what each of two devices added to the same list, and what neither removed', () => {
    const item = (id: string) =>
      fc.record({ id: fc.constant(id), text: fc.string({ maxLength: 4 }) });
    const base = fc.uniqueArray(fc.constantFrom('p', 'q', 'r', 's', 't'), { maxLength: 5 });
    /** An edit of `ids` by one device: some kept and shuffled, some of its own added. */
    const edit = (ids: readonly string[], own: readonly string[]) =>
      fc
        .tuple(fc.subarray([...ids]), fc.subarray([...own]))
        .chain(([kept, added]) =>
          fc.shuffledSubarray([...kept, ...added], { minLength: kept.length + added.length }),
        )
        .chain((order) => fc.tuple(...order.map((id) => item(id))));
    fc.assert(
      fc.property(
        base.chain((ids) =>
          fc.tuple(
            fc.tuple(...ids.map((id) => item(id))),
            edit(ids, ['a1', 'a2']),
            edit(ids, ['b1', 'b2']),
          ),
        ),
        ([start, mine, theirs]) => {
          const before = { mon: start };
          const ops = (after: readonly { id: string }[]) => diff(before, { mon: after });
          const both = applyOps(applyOps(before, ops(mine)), ops(theirs)) as {
            mon: { id: string }[];
          };
          const ids = (list: readonly { id: string }[]) => new Set(list.map((x) => x.id));
          const was = ids(start);
          const expected = new Set(
            [...ids(mine), ...ids(theirs)].filter(
              (id) => !was.has(id) || (ids(mine).has(id) && ids(theirs).has(id)),
            ),
          );
          expect(ids(both.mon)).toEqual(expected);
        },
      ),
      { numRuns: 500 },
    );
  });
});
