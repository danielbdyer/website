// Parses the planner document for the renderer: only the fields it shows, validated, with defaults for
// a planner saved before a field existed (a block with no type was a to-do; a week may lack a day). The
// renderer never relies on a cast, and never needs the app's own migration to read an old log.

import { z } from 'zod';

export interface Block {
  readonly id: string;
  readonly type: string;
  readonly text: string;
  readonly done?: boolean | undefined;
  readonly children?: readonly Block[] | undefined;
  readonly src?: string | undefined;
  readonly page?: string | undefined;
  readonly rows?: readonly (readonly string[])[] | undefined;
}

const blockSchema: z.ZodType<Block> = z.lazy(() =>
  z.object({
    id: z.string(),
    type: z.string().default('todo'),
    text: z.string().default(''),
    done: z.boolean().optional(),
    children: z.array(blockSchema).optional(),
    src: z.string().optional(),
    page: z.string().optional(),
    rows: z.array(z.array(z.string())).optional(),
  }),
);

const blocks = z.array(blockSchema).default([]);

export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend', 'notes'] as const;
export type DayKey = (typeof DAY_KEYS)[number];

const weekSchema = z.object({
  id: z.string(),
  start: z.string(),
  intention: z.string().optional(),
  days: z
    .object(
      Object.fromEntries(DAY_KEYS.map((key) => [key, blocks])) as Record<DayKey, typeof blocks>,
    )
    .default({
      mon: [],
      tue: [],
      wed: [],
      thu: [],
      fri: [],
      weekend: [],
      notes: [],
    }),
});

const listSchema = z.object({
  id: z.string(),
  name: z.string().default(''),
  kind: z.string().default('doc'),
  items: blocks,
  entries: z.array(z.object({ id: z.string(), date: z.string(), blocks })).default([]),
  columns: z.array(z.object({ id: z.string(), name: z.string(), blocks })).default([]),
  schedule: z.record(z.string(), blocks).default({}),
  tasks: z
    .array(z.object({ id: z.string(), name: z.string(), start: z.string(), end: z.string() }))
    .default([]),
});

const plannerSchema = z.object({
  week: weekSchema,
  archive: z.array(weekSchema).default([]),
  lists: z.array(listSchema).default([]),
});

export type Week = z.infer<typeof weekSchema>;
export type List = z.infer<typeof listSchema>;
export type Planner = z.infer<typeof plannerSchema>;

/** Parses a document for the renderer; throws, naming what is wrong, if it is not a planner. */
export const plannerOf = (document: unknown): Planner => plannerSchema.parse(document);
