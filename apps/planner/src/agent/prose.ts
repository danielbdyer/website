// Phrasings that read as mannered or sententious, which AGENTS.md directive 19 asks the house and its
// agents to avoid. The planner refuses an agent's comment that uses one marked `refuse`, and the
// house's `pnpm prose` lists every line on a branch that uses any of them. Text in double quotes or
// backticks is skipped, so a quote of a pattern is not a use of it. Pure, with no imports, so Node can
// run it from the house's scripts as it is.

export interface ProsePattern {
  /** A short example of the phrasing, shown where it is found. */
  readonly example: string;
  readonly pattern: RegExp;
  /** Whether the planner refuses an agent's comment that uses it. Only phrasings that plain writing
   *  rarely needs are refused; the rest are listed for a reader to look at. */
  readonly refuse: boolean;
}

export interface ProseMatch {
  readonly example: string;
  /** The words that matched. */
  readonly text: string;
  readonly refuse: boolean;
}

const WORD = String.raw`[a-z’']+`;

export const PROSE_PATTERNS: readonly ProsePattern[] = [
  {
    example: 'a noun, and the noun that verbs it',
    pattern: new RegExp(
      String.raw`, and (the|its|their) ${WORD} (that|which|who) ${WORD} (it|them)\b`,
      'iu',
    ),
    refuse: true,
  },
  { example: 'which is what makes it work', pattern: /\bwhich is (what|why|how)\b/iu, refuse: true },
  { example: 'the one that counts', pattern: /\bthe one that (counts|matters)\b/iu, refuse: true },
  {
    example: 'not a label, but a thread',
    pattern: new RegExp(
      String.raw`\bnot (just |only |merely )?${WORD}( ${WORD})?, but\b`,
      'iu',
    ),
    refuse: true,
  },
  { example: 'an em dash', pattern: /—/u, refuse: true },
  {
    example: 'and its instructions say so',
    pattern: new RegExp(String.raw`, and( ${WORD}){1,3} (say|says) so\b`, 'iu'),
    refuse: false,
  },
  {
    // A comma earlier in the same sentence makes this the end of a list, which is not listed.
    example: 'the panel’s state, and the person’s actions in it',
    pattern: /(?<!,[^.!?:;]*), and (the|its|what|it|when|where|how|why) [a-z]+/iu,
    refuse: false,
  },
  {
    example: 'anchor: the block that a discussion is about',
    pattern: new RegExp(String.raw`: (the|a|an) ${WORD} (that|which|who)\b`, 'iu'),
    refuse: false,
  },
  {
    example: 'where an annotation is a label',
    pattern: new RegExp(String.raw`, where (a|an|the) ${WORD} (is|are)\b`, 'iu'),
    refuse: false,
  },
  { example: 'kept beside the document', pattern: /\bbeside (the|it|its|them)\b/iu, refuse: false },
  { example: 'the line between', pattern: /\bthe line between\b/iu, refuse: false },
  {
    example: 'quietly, simply, gently',
    pattern: /\b(quietly|simply|gently|exactly|deeply|truly)\b/iu,
    refuse: false,
  },
];

const QUOTED = /"[^"]*"|“[^”]*”|`[^`]*`/gu;

/** Returns the phrasings a line uses, outside the text it quotes. */
export const findProsePatterns = (line: string): readonly ProseMatch[] => {
  const unquoted = line.replaceAll(QUOTED, '""');
  return PROSE_PATTERNS.flatMap(({ example, pattern, refuse }) => {
    const found = pattern.exec(unquoted);
    return found === null ? [] : [{ example, text: found[0].replace(/^[,:] ?/u, ''), refuse }];
  });
};
