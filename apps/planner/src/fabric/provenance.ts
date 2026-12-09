// When each thing in the planner was first and last written, and by whom, read off the log. A
// change names what it touches by id (ops.ts), and a seed holds whole things with their ids, so
// every id the log ever wrote can be dated without folding the planner. Pure. Written here, so it
// meets the house's bar from birth.

import type { PlannerEvent } from '../log/events';
import type { Op } from '../log/ops';

export interface Authorship {
  /** The first time this was written, and who wrote it then. */
  readonly first: string;
  readonly firstBy: string;
  /** The last time anything in it changed. */
  readonly last: string;
  /** Everyone who wrote it, in the order they first did. */
  readonly by: readonly string[];
}

export type Provenance = ReadonlyMap<string, Authorship>;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null;

/** Every id held anywhere inside a value: a seed's whole planner, or a block set whole. */
const idsIn = (value: unknown): readonly string[] => {
  if (Array.isArray(value)) return value.flatMap(idsIn);
  if (!isRecord(value)) return [];
  const own = typeof value.id === 'string' ? [value.id] : [];
  return [...own, ...Object.values(value).flatMap(idsIn)];
};

/** The ids an op touches: the things its path walks through, the item it names, what it sets. */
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
    case 'planner.drafted': {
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

/** Each id the log wrote, with when and by whom: one pass over the log, however long it grows. */
export const provenanceOf = (events: readonly PlannerEvent[]): Provenance =>
  events.reduce(
    (written, event) =>
      [...new Set(idsChangedBy(event))].reduce(
        (known, id) => known.set(id, addAuthorship(known.get(id), event.at, event.actor)),
        written,
      ),
    new Map<string, Authorship>(),
  );
