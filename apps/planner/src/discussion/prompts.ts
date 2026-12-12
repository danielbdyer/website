// Fills a schema's prompts (EPIC.md Phase 4). A prompt is a template with variables in braces; the
// planner fills each variable from what is around one block, and the agent does the thinking. The list
// of variables is fixed here, and a schema whose prompts use another is refused (check.ts). Pure.

import { renderView } from '../agent/read';
import { locateBlock, parseDocument, plainText, type Block } from '../agent/blocks';
import { latestDecisions } from './fold';
import { readableValue } from './readable';
import { findRelated, renderRelated } from './related';
import type { DiscussionState, Schema, Suggestion, Tag } from './types';

export const PROMPT_VARIABLES = [
  'block',
  'place',
  'children',
  'intention',
  'week',
  'tags',
  'decisions',
  'related',
] as const;
export type PromptVariable = (typeof PROMPT_VARIABLES)[number];

export type PromptValues = Readonly<Record<PromptVariable, string>>;

const VARIABLE = /\{([a-z]+)\}/g;
const RECENT_DECISIONS = 10;
const NONE = '(none)';

const isVariable = (name: string): name is PromptVariable =>
  (PROMPT_VARIABLES as readonly string[]).includes(name);

/** Returns the variable names a template uses, in order, with repeats. */
export const variablesIn = (template: string): readonly string[] =>
  [...template.matchAll(VARIABLE)].flatMap((match) => (match[1] === undefined ? [] : [match[1]]));

/** Returns the names a template uses that are not prompt variables. */
export const unknownVariables = (template: string): readonly string[] =>
  variablesIn(template).filter((name) => !isVariable(name));

/** Replaces each variable in the template with its value. */
export const fillTemplate = (template: string, values: PromptValues): string =>
  template.replaceAll(VARIABLE, (whole, name: string) => (isVariable(name) ? values[name] : whole));

/** Describes one field on a line of its own: its name, its kind or options, and its description. */
const describeField = ({ name, kind, options, description }: Tag['fields'][number]): string => {
  const values = kind === 'choice' ? `one of ${(options ?? []).join(', ')}` : kind;
  return `  - ${name} (${values})${description === '' ? '' : `: ${description}`}`;
};

/** Describes a schema's tags, each followed by its fields, one per line. */
export const describeTags = (schema: Schema): string =>
  schema.tags
    .flatMap((tag) => [`${tag.name}: ${tag.description}`, ...tag.fields.map(describeField)])
    .join('\n');

/** Describes a suggestion's tag and values, such as `person (name: Mom)`. A plain point is
 *  `point (text: …)`. */
export const describeSuggestion = (suggestion: Suggestion): string => {
  const tag = suggestion.tag ?? 'point';
  const values = Object.entries(suggestion.values).map(
    ([field, value]) => `${field}: ${readableValue(value)}`,
  );
  return values.length === 0 ? tag : `${tag} (${values.join(', ')})`;
};

const describeDecisions = (state: DiscussionState, schema: Schema): string => {
  const lines = latestDecisions(state, schema.id)
    .slice(-RECENT_DECISIONS)
    .map(
      ({ decision, suggestion, quote }) =>
        `${decision.kind} ${describeSuggestion(suggestion)} for "${quote}"`,
    );
  return lines.length === 0 ? NONE : lines.join('\n');
};

const childText = (block: Block): string => {
  const lines = (block.children ?? []).map((child) => `- ${plainText(child)}`);
  return lines.length === 0 ? NONE : lines.join('\n');
};

/** Returns the value of every prompt variable for one block. */
export const promptValues = (
  document: unknown,
  state: DiscussionState,
  schema: Schema,
  blockId: string,
): PromptValues => {
  const doc = parseDocument(document);
  const { block, list } = locateBlock(doc, blockId);
  const intention = doc.week.intention?.trim() ?? '';
  return {
    block: plainText(block),
    place: list.label,
    children: childText(block),
    intention: intention === '' ? NONE : intention,
    week: renderView(document, { kind: 'week' }),
    tags: describeTags(schema),
    decisions: describeDecisions(state, schema),
    related: renderRelated(findRelated(doc, state, { block: blockId })),
  };
};
