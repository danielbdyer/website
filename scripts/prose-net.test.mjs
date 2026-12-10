import { describe, expect, it } from 'vitest';
import { addedLines, fileLines, findings } from './prose-net.mjs';

const DIFF = `diff --git a/DECISIONS.md b/DECISIONS.md
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -10,0 +11,2 @@ Heading
+The latest decision is the one that counts.
+Plain words here.
@@ -40 +42 @@ Other
-old line
+A thing, and the agent that reads it.
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -1 +1 @@
+"x": "which is what makes it"`;

describe('the lines a branch adds', () => {
  it('reads the files and line numbers from a diff with no context', () => {
    expect(addedLines(DIFF)).toEqual([
      { file: 'DECISIONS.md', line: 11, text: 'The latest decision is the one that counts.' },
      { file: 'DECISIONS.md', line: 12, text: 'Plain words here.' },
      { file: 'DECISIONS.md', line: 42, text: 'A thing, and the agent that reads it.' },
      { file: 'package.json', line: 1, text: '"x": "which is what makes it"' },
    ]);
  });

  it('lists each phrasing found, in files with text the house writes', () => {
    expect(
      findings(addedLines(DIFF)).map(
        ({ file, line, example }) => `${file}:${String(line)} ${example}`,
      ),
    ).toEqual([
      'DECISIONS.md:11 the one that counts',
      'DECISIONS.md:42 a noun, and the noun that verbs it',
      'DECISIONS.md:42 the panel’s state, and the person’s actions in it',
    ]);
  });

  it('numbers a whole file’s lines from 1', () => {
    expect(fileLines('a.md', 'one\ntwo')).toEqual([
      { file: 'a.md', line: 1, text: 'one' },
      { file: 'a.md', line: 2, text: 'two' },
    ]);
  });
});
