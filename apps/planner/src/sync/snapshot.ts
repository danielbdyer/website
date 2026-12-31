// A snapshot is the projection of the shared log through one seq. The server keeps the latest, so a
// device that is far behind receives it and the events after it, not the whole log. Every event stays
// in the shared log; a snapshot can always be computed again from it.

import { z } from 'zod';
import { completeProjection, type Projection } from '../log/project';
import { PIECE_CHARS, slices } from './protocol';

/** The version of a projection's shape and of how events are applied. Raise it when either changes:
 *  the server then computes its snapshot again, and sends one only to devices with the same version. */
export const SNAPSHOT_VERSION = 1;

/** The number of events after which the server keeps a new snapshot. A device at least this far behind
 *  the snapshot receives it instead of the events. */
export const SNAPSHOT_EVERY = 1000;

/** A snapshot as it is stored and sent: its seq, and its JSON text in parts. */
export interface Snapshot {
  readonly seq: number;
  readonly parts: readonly string[];
}

const shape = z.object({
  document: z.record(z.string(), z.unknown()).optional(),
  drafts: z.record(z.string(), z.string()),
  discussions: z.record(z.string(), z.unknown()),
  step: z.number().int().positive(),
});

export const toSnapshot = (projection: Projection): Snapshot => ({
  seq: projection.step,
  parts: slices(JSON.stringify(projection), PIECE_CHARS),
});

/** Returns the projection a snapshot holds, or undefined if its text is not one. */
export const readSnapshot = ({ seq, parts }: Snapshot): Projection | undefined => {
  try {
    const value: unknown = JSON.parse(parts.join(''));
    const read = shape.safeParse(value);
    return read.success && read.data.step === seq
      ? completeProjection(value as Partial<Projection>)
      : undefined;
  } catch {
    return undefined;
  }
};
