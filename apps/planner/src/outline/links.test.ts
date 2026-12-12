// Tests for what a placed point's links show (links.ts): the name its point or goal has now, and the
// page it opens.

import { describe, expect, it } from 'vitest';
import type { PlannerDocument } from '../agent/blocks';
import { newId, planner } from '../discussion/fixtures';
import { nameOfLink, pageOfLink } from './links';
import { placeTrees, type OutlinePoint } from './place';

const point = (id: string, name: string): OutlinePoint => ({
  name,
  values: {},
  ref: { id, discussion: 'd1', quoted: ['b1'] },
});

/** A planner with a goal, g1, and a placed tree: Walks, with Water under it. */
const plannerWithTree = (): PlannerDocument => {
  const doc = {
    ...planner(),
    lists: [
      ...planner().lists,
      { id: 'g', name: 'Goals', kind: 'doc', items: [{ id: 'g1', type: 'goal', text: 'Run far' }] },
    ],
  } as PlannerDocument;
  return placeTrees(
    doc,
    [
      {
        kind: 'point',
        point: point('p1', 'Walks'),
        children: [{ kind: 'point', point: point('p2', 'Water'), children: [] }],
      },
    ],
    newId,
  );
};

/** Renames the page or block that holds point `id` to `name`. */
const withName = (doc: PlannerDocument, id: string, name: string): PlannerDocument => ({
  ...doc,
  lists: (doc.lists ?? []).map((page) =>
    page.point?.id === id
      ? { ...page, name }
      : {
          ...page,
          items: (page.items ?? []).map((block) =>
            block.point?.id === id ? { ...block, text: name } : block,
          ),
        },
  ),
});

describe('a link in the outline', () => {
  it('shows the name its point has now, after the person renames it', () => {
    const doc = withName(withName(plannerWithTree(), 'p1', 'Long walks'), 'p2', 'Cold water');
    expect(nameOfLink(doc, { id: 'p1', name: 'Walks' })).toBe('Long walks');
    expect(nameOfLink(doc, { id: 'p2', name: 'Water' })).toBe('Cold water');
  });

  it('shows a goal’s words, or the name it was written with when nothing has its id', () => {
    expect(nameOfLink(plannerWithTree(), { id: 'g1', name: 'Run' })).toBe('Run far');
    expect(nameOfLink(plannerWithTree(), { id: 'gone', name: 'Rest' })).toBe('Rest');
  });

  it('opens the page where its point lives, or the page that holds its goal', () => {
    const doc = plannerWithTree();
    expect(pageOfLink(doc, 'p2')?.name).toBe('Walks');
    expect(pageOfLink(doc, 'g1')?.id).toBe('g');
    expect(pageOfLink(doc, 'gone')).toBeUndefined();
  });
});
