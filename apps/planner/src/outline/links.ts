// What a placed point's links show in the outline (EPIC.md Phase 4, "Adding to a schema, links by
// id, and queries"). A link keeps the id of the point or goal it goes to. The outline shows the name
// that point or goal has now: a placed page's name, a placed block's words, or a goal's words. A
// link opens the page where its point lives, or the page that holds its goal. Pure.

import {
  everyBlock,
  listGoals,
  plainText,
  type Page,
  type PlannerDocument,
  type PointLink,
} from '../agent/blocks';
import { isPlacedPoint, pageHoldingPoint } from './place';

/** Returns the page a link opens: the page where its point lives, or the page that holds its
 *  goal. */
export const pageOfLink = (doc: PlannerDocument, id: string): Page | undefined =>
  pageHoldingPoint(doc, id) ?? listGoals(doc).find(({ block }) => block.id === id)?.page;

/** Returns the name a link's point or goal has now, or the name it had when the link was written
 *  when it can't be found. */
export const nameOfLink = (doc: PlannerDocument, link: PointLink): string => {
  const page = (doc.lists ?? []).find(({ point }) => point?.id === link.id);
  if (page !== undefined) return page.name ?? link.name;
  const found = everyBlock(doc).find(
    ({ block }) => (isPlacedPoint(block) && block.point?.id === link.id) || block.id === link.id,
  );
  const name = found === undefined ? '' : plainText(found.block).trim();
  return name === '' ? link.name : name;
};
