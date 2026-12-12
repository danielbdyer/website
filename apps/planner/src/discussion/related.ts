// Finds what in the planner shares words with a block, or with any text an agent gives (EPIC.md
// Phase 4, "Suggestions move it forward"): other blocks, goals, and the suggestions the person
// accepted. A word counts for more the fewer texts hold it, so a rare shared word ranks above a
// common one. The agent reads the list and decides what links. Pure.

import { everyBlock, idsWithin, locateBlock, parseDocument, plainText } from '../agent/blocks';
import type { PlannerDocument } from '../agent/blocks';
import { fail } from './check';
import { acceptedEntities } from './entities';
import { readableValue, readableValues } from './readable';
import type { DiscussionState } from './types';

export const RELATED = { most: 8, limit: 30, shortest: 3, longest: 200 } as const;

const STOP_WORDS = new Set(
  `about above after again against all also and any are aren because been before being below between
  both but can cannot could did didn does doesn doing don down during each even ever every few for from
  further get got had hadn has hasn have haven having her here hers herself him himself his how into
  isn its itself just let like more most much must mustn myself need nor not now off once one only
  other ought our ours ourselves out over own really same she should shouldn some still such than that
  the their theirs them themselves then there these they this those through too under until upon very
  want was wasn way were weren what when where which while who whom why will with without won would
  wouldn yet you your yours yourself yourselves`.split(/\s+/),
);

/** A text an agent may link to, with the words it holds. */
interface Candidate {
  readonly line: string;
  readonly words: ReadonlySet<string>;
}

/** One thing that shares words with the query, with the words it shares, rarest first. */
export interface RelatedMatch {
  readonly line: string;
  readonly shared: readonly string[];
  readonly score: number;
}

/** What to find related things for: a block, some text, or both. */
export interface RelatedRequest {
  readonly block?: string | undefined;
  readonly text?: string | undefined;
  /** How many to list. Default: eight. */
  readonly limit?: number | undefined;
}

const singular = (word: string): string =>
  word.length > 4 && word.endsWith('s') && !/(ss|us|is)$/.test(word) ? word.slice(0, -1) : word;

/** Returns the words that can show two texts are related: lowercase, singular, at least three
 *  letters, and not among the common words every text holds. */
export const wordsOf = (text: string): ReadonlySet<string> =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).flatMap((each) => {
      const word = singular(each);
      return word.length >= RELATED.shortest && !STOP_WORDS.has(word) ? [word] : [];
    }),
  );

const clip = (text: string): string =>
  text.length > RELATED.longest ? `${text.slice(0, RELATED.longest)}…` : text;

const blockCandidates = (doc: PlannerDocument, without: ReadonlySet<string>) =>
  everyBlock(doc).flatMap(({ block, place }): readonly Candidate[] => {
    const text = plainText(block).trim();
    const kind = block.type === 'goal' ? 'goal' : 'block';
    return without.has(block.id) || text === ''
      ? []
      : [{ line: `${kind} ${block.id}, ${place}: "${clip(text)}"`, words: wordsOf(text) }];
  });

const entityCandidates = (state: DiscussionState, without: ReadonlySet<string>) =>
  acceptedEntities(state).flatMap(({ suggestion, quote }): readonly Candidate[] =>
    without.has(suggestion.block)
      ? []
      : [
          {
            line: `accepted suggestion ${suggestion.id}, for "${clip(quote)}": ${readableValues(suggestion)}`,
            words: wordsOf(Object.values(suggestion.values).map(readableValue).join(' ')),
          },
        ],
  );

/** Ranks the candidates by the words they share with the query, each word weighted by how few texts
 *  hold it, and keeps the first `most`. */
const rank = (
  query: ReadonlySet<string>,
  candidates: readonly Candidate[],
  most: number,
): readonly RelatedMatch[] => {
  const holding = (word: string) =>
    1 + candidates.filter((candidate) => candidate.words.has(word)).length;
  const weight = new Map(
    [...query].map((word) => [word, Math.log((candidates.length + 2) / holding(word))]),
  );
  const weightOf = (word: string) => weight.get(word) ?? 0;
  return candidates
    .flatMap(({ line, words }) => {
      const shared = [...query]
        .filter((word) => words.has(word))
        .toSorted((a, b) => weightOf(b) - weightOf(a) || a.localeCompare(b));
      const score = shared.reduce((sum, word) => sum + weightOf(word), 0);
      return shared.length === 0 ? [] : [{ line, shared, score }];
    })
    .toSorted((a, b) => b.score - a.score || a.line.localeCompare(b.line))
    .slice(0, most);
};

/** Returns the blocks, goals and accepted suggestions that share words with a block, with some text,
 *  or with both. A block, the blocks under it and the suggestions for them are left out. */
export const findRelated = (
  document: unknown,
  state: DiscussionState,
  request: RelatedRequest,
): readonly RelatedMatch[] => {
  const doc = parseDocument(document);
  const block = request.block === undefined ? undefined : locateBlock(doc, request.block).block;
  const text = [block === undefined ? '' : plainText(block), request.text ?? ''].join(' ');
  if (text.trim() === '') fail('Give a block id, some text, or both.');
  const without = new Set(block === undefined ? [] : idsWithin(block));
  return rank(
    wordsOf(text),
    [...blockCandidates(doc, without), ...entityCandidates(state, without)],
    Math.min(request.limit ?? RELATED.most, RELATED.limit),
  );
};

/** Lists related things one per line, each with the words it shares. */
export const renderRelated = (related: readonly RelatedMatch[]): string =>
  related.length === 0
    ? '(none)'
    : related.map(({ line, shared }) => `- ${line} (shares: ${shared.join(', ')})`).join('\n');

/** Renders what shares words with a block or some text, for the find_related tool. */
export const renderRelatedView = (
  document: unknown,
  state: DiscussionState,
  request: RelatedRequest,
): string => {
  const related = findRelated(document, state, request);
  return related.length === 0
    ? 'Nothing else in the planner shares words with it.'
    : [
        'Blocks, goals and accepted suggestions that share words with it, most first:',
        renderRelated(related),
      ].join('\n');
};
