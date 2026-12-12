// Reads from the log when each item in the planner was first and last written, and by whom. A change
// names the items it changes by id (ops.ts), and a seed holds whole items with their ids, so every id in
// the log can be dated without projecting the planner. Pure.

import type { PlannerEvent } from '../log/events';
import type { Op } from '../log/ops';

export interface Authorship {
  /** When it was first written, and by whom. */
  readonly first: string;
  readonly firstBy: string;
  /** When anything in it last changed. */
  readonly last: string;
  /** Every actor who wrote it, in order of their first write. */
  readonly by: readonly string[];
}

export type Provenance = ReadonlyMap<string, Authorship>;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

/** Returns every id anywhere inside a value, such as a seed's whole planner or a block set whole. */
const idsIn = (value: unknown): readonly string[] => {
  if (Array.isArray(value)) return value.flatMap(idsIn);
  if (!isRecord(value)) return [];
  const own = typeof value.id === 'string' ? [value.id] : [];
  return [...own, ...Object.values(value).flatMap(idsIn)];
};

/** Returns the ids an op changes: the ids in its path, the item it names, and the ids in its value. */
const idsOf = (op: Op): readonly string[] => {
  const walked = op.path.flatMap((segment) => (typeof segment === 'string' ? [] : [segment.id]));
  const named = 'id' in op ? [op.id] : [];
  const set = op.op === 'set' || op.op === 'insert' ? idsIn(op.value) : [];
  return [...walked, ...named, ...set];
};

const idsChangedBy = (event: PlannerEvent): readonly string[] => {
  switch (event.kind) {
    case 'planner.seeded': {
      return idsIn(event.payload.document);
    }
    case 'planner.changed': {
      return event.payload.ops.flatMap(idsOf);
    }
    case 'planner.drafted':
    case 'schema.defined':
    case 'schema.chosen':
    case 'schema.withdrawn':
    case 'discussion.opened':
    case 'discussion.commented':
    case 'discussion.decided':
    case 'retrieval.surfaced':
    case 'planner.opened': {
      return [];
    }
  }
};

const addAuthorship = (known: Authorship | undefined, at: string, actor: string): Authorship =>
  known === undefined
    ? { first: at, firstBy: actor, last: at, by: [actor] }
    : {
        ...known,
        last: at > known.last ? at : known.last,
        by: known.by.includes(actor) ? known.by : [...known.by, actor],
      };

/** Returns when and by whom each id in the log was written, in one pass over the log. */
export const provenanceOf = (events: readonly PlannerEvent[]): Provenance =>
  events.reduce(
    (written, event) =>
      [...new Set(idsChangedBy(event))].reduce(
        (known, id) => known.set(id, addAuthorship(known.get(id), event.at, event.actor)),
        written,
      ),
    new Map<string, Authorship>(),
  );
