// The shapes of schemas, discussions and decisions (EPIC.md Phase 4, DECISIONS.md D-011). A schema is
// data: the code that checks and folds discussions reads its tags and fields and never names one.

import { z } from 'zod';

export const FIELD_KINDS = ['text', 'number', 'date', 'choice', 'link'] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

export const DECISION_KINDS = ['accepted', 'declined', 'revised', 'later'] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];

const name = z.string().min(1).max(60);

export const fieldShape = z.object({
  name,
  description: z.string(),
  kind: z.enum(FIELD_KINDS),
  /** The values a choice field allows. Only a choice field has options. */
  options: z.array(name).readonly().optional(),
});

export const tagShape = z.object({
  name,
  description: z.string(),
  fields: z.array(fieldShape).readonly(),
});

export const promptShape = z.object({
  name,
  description: z.string(),
  /** Text with variables in braces, such as {block}, that the planner fills (prompts.ts). */
  template: z.string().min(1),
});

export const schemaShape = z.object({
  id: name,
  /** The id of the schema this one came from, or null for a first schema. */
  parent: z.string().nullable(),
  note: z.string(),
  tags: z.array(tagShape).readonly(),
  prompts: z.array(promptShape).readonly(),
});

/** What `add_to_schema` takes for a tag: a new tag with its fields, or the name of a tag the schema
 *  has with only its new fields. */
export const tagAdditionShape = z.object({
  name,
  /** Needed for a new tag. For a tag the schema has, leave it out or give it as it is. */
  description: z.string().optional(),
  fields: z.array(fieldShape).readonly(),
});

/** What a schema leaves out of its parent on purpose: tags, fields as Tag.field, and prompts. */
export const removalsShape = z.object({
  tags: z.array(name).readonly().optional(),
  fields: z.array(z.string().min(1)).readonly().optional(),
  prompts: z.array(name).readonly().optional(),
});

export const anchorShape = z.object({
  block: z.string().min(1),
  /** The block's text when the discussion was opened. */
  quote: z.string(),
});

/** A link to a point, a part or a goal: its id, with the name it had when the link was written. */
export const linkShape = z.object({ id: z.string().min(1), name: z.string().min(1) });

/** A value as it is kept: a link field's value is a list of links. */
export const fieldValue = z.union([z.string(), z.number(), z.array(linkShape).readonly()]);

/** A value as an agent sends it: a link field's value is a name, or a list of names. */
export const inputValue = z.union([z.string(), z.number(), z.array(z.string()).readonly()]);

export const suggestionShape = z.object({
  id: z.string().min(1),
  /** The anchored block the tag is suggested for. */
  block: z.string().min(1),
  /** The tag suggested, or none for a plain point: words alone, in the value `text`. */
  tag: name.optional(),
  values: z.record(z.string(), fieldValue),
  /** The name of the point this one sits under: a part of the same packet, a part of an earlier
   *  packet in the discussion, or something the person has. Null in an update moves the point to
   *  the top, where it is the root of a tree of its own. */
  parent: z.string().min(1).nullable().optional(),
  /** For each value that came from the block, the block's words it came from, by field name. A
   *  value with no quote is inferred. Written before packets, a suggestion has none. */
  quotes: z.record(z.string(), z.string()).optional(),
  /** The agent's estimate, from 0 to 1, that the person will accept it. Written before packets, a
   *  suggestion has none. */
  confidence: z.number().min(0).max(1).optional(),
});

export const newCommentShape = z.object({
  id: z.string().min(1),
  text: z.string(),
  suggestions: z.array(suggestionShape).readonly(),
});

export type Field = z.infer<typeof fieldShape>;
export type Tag = z.infer<typeof tagShape>;
export type Prompt = z.infer<typeof promptShape>;
export type Schema = z.infer<typeof schemaShape>;
export type TagAddition = z.infer<typeof tagAdditionShape>;
export type Removals = z.infer<typeof removalsShape>;
export type Anchor = z.infer<typeof anchorShape>;
export type Link = z.infer<typeof linkShape>;
export type FieldValue = z.infer<typeof fieldValue>;
export type InputValue = z.infer<typeof inputValue>;
export type Suggestion = z.infer<typeof suggestionShape>;
export type NewComment = z.infer<typeof newCommentShape>;

/** Who wrote an event, and when. */
export interface Activity {
  readonly by: string;
  readonly at: string;
}

export type DefinedSchema = Schema &
  Activity & {
    /** Who withdrew it, and when, if it was withdrawn (`schema.withdrawn`). */
    readonly withdrawn?: Activity | undefined;
  };

/** What an agent adds to a schema with `add_to_schema`. */
export interface SchemaAdditions {
  readonly id: string;
  readonly note: string;
  readonly tags: readonly TagAddition[];
  readonly prompts: readonly Prompt[];
}

export type Comment = NewComment & Activity;

export interface Decision extends Activity {
  readonly suggestion: string;
  readonly kind: DecisionKind;
  /** For a revision, the person's words for what they mean. */
  readonly words?: string | undefined;
}

export interface Discussion {
  readonly id: string;
  /** Its place in the order discussions were opened, counting from 1 (INV-PLN-020). */
  readonly number: number;
  /** The id of the schema the discussion reads with. */
  readonly schema: string;
  /** The blocks it was opened about, then any a later comment brought in. */
  readonly anchors: readonly Anchor[];
  /** In order. The first is the comment the discussion was opened with. */
  readonly comments: readonly Comment[];
  /** Every decision, in order. For each suggestion, the latest decision is used. */
  readonly decisions: readonly Decision[];
}

export interface DiscussionState {
  readonly schemas: Readonly<Record<string, DefinedSchema>>;
  /** The id of the schema the person chose last, or null for the starter schema. */
  readonly inUse: string | null;
  readonly discussions: Readonly<Record<string, Discussion>>;
}
