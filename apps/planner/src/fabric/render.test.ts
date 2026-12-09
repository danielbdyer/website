// The planner as the fabric's folder (DECISIONS.md D-009): what Danny wrote carries across as
// markdown, under the day it sits in; each file says when it was written and by whom; an agent's
// line says so; and the same log gives the same folder, byte for byte.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { changedEvent, seededEvent, type PlannerEvent, type NewEvent, AUTHOR } from '../log/events';
import { provenanceOf } from './provenance';
import { dayName, folderOf } from './render';
import { markdownOf, plainOf } from './text';

const AGENT = 'agent:session-7';

const withSteps = (events: readonly NewEvent[]): readonly PlannerEvent[] =>
  events.map((event, index): PlannerEvent => ({ ...event, step: index + 1 }));

const emptyDays = { mon: [], tue: [], wed: [], thu: [], fri: [], weekend: [], notes: [] };

const planner = {
  version: 1,
  week: {
    id: 'week-1',
    start: '2026-12-07',
    intention: 'Rest <b>before</b> earning it',
    days: {
      ...emptyDays,
      mon: [
        { id: 'b1', type: 'todo', text: 'Call <i>mum</i>', done: true },
        { id: 'b2', type: 'todo', text: 'Write the &amp; essay' },
      ],
      notes: [{ id: 'b3', type: 'text', text: 'A <a href="https://example.com">link</a> kept' }],
    },
  },
  archive: [
    { id: 'week-0', start: '2026-11-30', days: { ...emptyDays } },
    {
      id: 'week-a',
      start: '2026-11-23',
      days: { ...emptyDays, fri: [{ id: 'b0', type: 'bullet', text: 'An older Friday' }] },
    },
  ],
  lists: [
    {
      id: 'morning',
      name: 'Morning pages',
      kind: 'journal',
      items: [],
      entries: [
        {
          id: 'e1',
          date: '2026-12-08',
          blocks: [
            { id: 'b4', type: 'text', text: 'Slept well.' },
            { id: 'b5', type: 'image', text: 'the window', src: 'data:image/png;base64,AAAA' },
          ],
        },
      ],
    },
  ],
  folders: [],
  routines: [],
  settings: {},
};

const log = withSteps([
  seededEvent({ actor: AUTHOR }, '2026-12-07T08:00:00.000Z', planner),
  changedEvent({ actor: AUTHOR }, '2026-12-08T09:30:00.000Z', [
    { op: 'set', path: ['week', 'days', 'mon', { id: 'b2' }, 'done'], value: false },
  ]),
  changedEvent(
    { actor: AGENT, because: 'Danny asked for a reminder' },
    '2026-12-09T07:15:00.000Z',
    [
      {
        op: 'insert',
        path: ['week', 'days', 'tue'],
        id: 'b6',
        after: null,
        value: { id: 'b6', type: 'todo', text: 'Stretch before the standup' },
      },
    ],
  ),
]);

describe('a line of the editor, as markdown', () => {
  it('keeps emphasis, links and characters, and lets every other tag go', () => {
    expect(markdownOf('<b>bold</b> <em>soft</em> <s>gone</s> <code>x</code>')).toBe(
      '**bold** *soft* ~~gone~~ `x`',
    );
    expect(markdownOf('<span style="color:red">red</span> &lt;3 &#8212;')).toBe('red <3 —');
    expect(markdownOf('<a href="https://a.b/c">there</a>')).toBe('[there](https://a.b/c)');
  });

  it('gives a title or a summary as plain words, cut to length', () => {
    expect(plainOf('<b>A</b> <a href="y">x</a>  <i>b</i>')).toBe('A x b');
    expect(plainOf('a'.repeat(300), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('names a day the same way on every machine', () => {
    expect(dayName('2026-12-07')).toBe('7 December 2026');
  });
});

describe('who wrote what, and when', () => {
  it('dates everything a seed held, and everything a change touched', () => {
    const provenance = provenanceOf(log);
    expect(provenance.get('b1')).toEqual({
      first: '2026-12-07T08:00:00.000Z',
      firstBy: AUTHOR,
      last: '2026-12-07T08:00:00.000Z',
      by: [AUTHOR],
    });
    expect(provenance.get('b2')?.last).toBe('2026-12-08T09:30:00.000Z');
    expect(provenance.get('b6')?.firstBy).toBe(AGENT);
    expect(provenance.get('b6')?.by).toEqual([AGENT]);
  });
});

describe('the folder', () => {
  const folder = folderOf(log);

  it('holds a file per week written in, and per page, in order of path', () => {
    expect([...folder.keys()]).toEqual([
      'pages/morning.md',
      'weeks/2026-11-23.md',
      'weeks/2026-12-07.md',
    ]);
  });

  it('writes the week as Danny wrote it, under its days, with its frontmatter', () => {
    expect(folder.get('weeks/2026-12-07.md')).toBe(
      [
        '---',
        'title: "Week of 7 December 2026"',
        'kind: "week"',
        'written: "2026-12-07T08:00:00.000Z"',
        'touched: "2026-12-09T07:15:00.000Z"',
        'by: ["agent:session-7", "author:danny"]',
        'summary: "Rest before earning it"',
        '---',
        '',
        '# Week of 7 December 2026',
        '',
        '> Rest before earning it',
        '',
        '## Monday',
        '',
        '- [x] Call *mum*',
        '- [ ] Write the & essay',
        '',
        '## Tuesday',
        '',
        '- [ ] Stretch before the standup *(added by agent:session-7)*',
        '',
        '## Notes',
        '',
        'A [link](https://example.com) kept',
        '',
      ].join('\n'),
    );
  });

  it('writes a journal by its entries, and a picture by its caption, never its bytes', () => {
    const page = folder.get('pages/morning.md') ?? '';
    expect(page).toContain('kind: "journal"');
    expect(page).toContain('summary: "Slept well."');
    expect(page).toContain('## 8 December 2026\n\nSlept well.\n*[picture: the window]*');
    expect(page).not.toContain('base64');
  });

  it('leaves out a page with nothing written in it', () => {
    const blank = withSteps([
      seededEvent({ actor: AUTHOR }, '2026-12-07T00:00:00.000Z', {
        ...planner,
        lists: [{ id: 'icebox', name: 'Icebox', items: [{ id: 'x', type: 'todo', text: '' }] }],
      }),
    ]);
    expect([...folderOf(blank).keys()].some((name) => name.startsWith('pages/'))).toBe(false);
  });

  it('is empty before the log holds a planner', () => {
    expect(folderOf([]).size).toBe(0);
  });

  it('reads a planner saved before blocks had types', () => {
    const old = withSteps([
      seededEvent({ actor: AUTHOR }, '2026-01-05T00:00:00.000Z', {
        week: { id: 'w', start: '2026-01-05', days: { mon: [{ id: 'x', text: 'bare' }] } },
        lists: [],
      }),
    ]);
    expect(folderOf(old).get('weeks/2026-01-05.md')).toContain('- [ ] bare');
  });
});

describe('the same log, the same folder', () => {
  const words = fc.stringMatching(/^[a-z][a-z ]{0,20}[a-z]$/);

  it('rebuilds byte for byte, and loses no line written', () => {
    fc.assert(
      fc.property(fc.array(words, { minLength: 1, maxLength: 12 }), (texts) => {
        const blocks = texts.map((text, index) => ({
          id: `t${String(index)}`,
          type: 'todo',
          text,
        }));
        const events = withSteps([
          seededEvent({ actor: AUTHOR }, '2026-12-07T00:00:00.000Z', {
            week: { id: 'w', start: '2026-12-07', days: { ...emptyDays, wed: blocks } },
            archive: [],
            lists: [],
          }),
        ]);
        const once = folderOf(events);
        const week = once.get('weeks/2026-12-07.md') ?? '';
        expect(folderOf(events)).toEqual(once);
        expect(texts.every((text) => week.includes(`- [ ] ${text}\n`))).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
