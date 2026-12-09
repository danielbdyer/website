// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import { DAY_KEYS, type AppData, type Block, type List, type Week } from '../../types';
import { dayDate, formatWeekShort, toISODate } from '../../week';
import { DAY_LABEL, isIsoDate } from '../days';
import { describe } from '../describe';
import { resolveGoal } from '../find';
import { str, toolError, type Args, type ToolSpec } from '../spec';
import { plain, shortId } from '../words';

const STATUSES = new Set(['any', 'done', 'open']);
const SCOPES = new Set(['all', 'week', 'archive', 'pages']);

/** Validates the search arguments and returns the parsed query. */
function searchQuery({ query, goal, status, from, to, where, limit }: Args) {
  const words = str(query).toLowerCase().split(/\s+/).filter(Boolean);
  const g = str(goal).trim() ? resolveGoal(str(goal)) : undefined;
  if (words.length === 0 && !g) throw toolError('Give some words to look for, a goal, or both.');
  const want = str(status).trim().toLowerCase() || 'any';
  if (!STATUSES.has(want)) throw toolError('status must be any, done or open.');
  const lo = str(from).trim();
  const hi = str(to).trim();
  if ((lo && !isIsoDate(lo)) || (hi && !isIsoDate(hi)))
    throw toolError('from and to must be dates written as YYYY-MM-DD.');
  const scope = str(where).trim().toLowerCase() || 'all';
  if (!SCOPES.has(scope)) throw toolError('where must be all, week, archive or pages.');
  const max = Math.max(1, Math.floor(Number(limit) || 25));
  return { words, g, want, lo, hi, scope, max, dated: !!(lo || hi) };
}

type Query = ReturnType<typeof searchQuery>;

interface Hit {
  place: string;
  block: Block;
}

const inRange = (q: Query, start: string, end = start) =>
  (!q.lo || end >= q.lo) && (!q.hi || start <= q.hi);

function matches(q: Query, b: Block): boolean {
  if (q.g && b.goalId !== q.g.id) return false;
  if (q.want === 'done' && !(b.type === 'todo' && b.done)) return false;
  if (q.want === 'open' && !(b.type === 'todo' && !b.done)) return false;
  if (q.words.length > 0) {
    const t = plain(b.text).toLowerCase();
    if (!q.words.every((w) => t.includes(w))) return false;
  }
  return true;
}

/** The blocks that match, at any depth, each with where it was found. */
const collect = (q: Query, blocks: Block[], place: string): Hit[] =>
  blocks.flatMap((b) => [
    ...(matches(q, b) ? [{ place, block: b }] : []),
    ...(b.children?.length ? collect(q, b.children, place) : []),
  ]);

const weekEnd = (w: Week) => toISODate(dayDate(w.start, 6));

const lookIn = (q: Query, scope: string) => q.scope === 'all' || q.scope === scope;

function weekHits(q: Query, data: AppData): Hit[] {
  if (!lookIn(q, 'week') || !inRange(q, data.week.start, weekEnd(data.week))) return [];
  return DAY_KEYS.flatMap((d) => collect(q, data.week.days[d], `This week · ${DAY_LABEL[d]}`));
}

function archiveHits(q: Query, data: AppData): Hit[] {
  if (!lookIn(q, 'archive')) return [];
  return data.archive
    .filter((w) => inRange(q, w.start, weekEnd(w)))
    .flatMap((w) =>
      DAY_KEYS.flatMap((d) =>
        collect(q, w.days[d], `Week of ${formatWeekShort(w.start)} · ${DAY_LABEL[d]}`),
      ),
    );
}

/** A page's items, template and cards carry no dates, so a date range leaves them out. */
const undatedHits = (q: Query, l: List): Hit[] =>
  q.dated
    ? []
    : [
        ...collect(q, l.items, l.name),
        ...(l.template ? collect(q, l.template, `${l.name} › template`) : []),
        ...(l.columns ?? []).flatMap((c) => collect(q, c.blocks, `${l.name} › ${c.name}`)),
      ];

function pageHits(q: Query, data: AppData): Hit[] {
  if (!lookIn(q, 'pages')) return [];
  return data.lists.flatMap((l) => [
    ...undatedHits(q, l),
    ...(l.entries ?? [])
      .filter((e) => inRange(q, e.date))
      .flatMap((e) => collect(q, e.blocks, `${l.name} · ${e.date}`)),
    ...Object.entries(l.schedule ?? {})
      .filter(([date]) => inRange(q, date))
      .flatMap(([date, bs]) => collect(q, bs, `${l.name} · ${date}`)),
  ]);
}

/** Lists the hits grouped by place, with each place's name before its first hit. */
const hitLines = (shown: Hit[]): string[] =>
  shown.flatMap((h, i) => [
    ...((shown[i - 1]?.place ?? '') === h.place ? [] : [`${h.place}:`]),
    `  ${describe(h.block)} (id ${shortId(h.block.id)})`,
  ]);

export const searchTool: ToolSpec = {
  name: 'search',
  description:
    'Find items anywhere: this week, every archived week, and the pages (items, journal entries, board cards, social posts). Match by words in the text, by goal, by done or open, and by a date range (weeks and journal entries carry dates; page items don\'t, so a date range leaves them out). Newest first, so the first hit answers "when did I last touch X?"; goal + done + a date range answers "what did I finish for hiring in August?".',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description:
          'Words to look for in the text; all of them must appear. Optional when a goal is given.',
      },
      goal: { type: 'string', description: 'Only items linked to this goal, by name.' },
      status: {
        type: 'string',
        enum: ['any', 'done', 'open'],
        description: 'Only done or only open to-dos. Defaults to any.',
      },
      from: {
        type: 'string',
        description: 'Earliest date, as YYYY-MM-DD. Weeks that touch the range count.',
      },
      to: { type: 'string', description: 'Latest date, as YYYY-MM-DD.' },
      where: {
        type: 'string',
        enum: ['all', 'week', 'archive', 'pages'],
        description: 'Where to look. Defaults to all.',
      },
      limit: { type: 'number', description: 'How many hits to list. Defaults to 25.' },
    },
  },
  annotations: { readOnlyHint: true, untrustedContentHint: true },
  execute: (args) => {
    const q = searchQuery(args);
    const { data } = useStore.getState();
    const inWeek = weekHits(q, data);
    const inArchive = archiveHits(q, data);
    const onPages = pageHits(q, data);
    const hits = [...inWeek, ...inArchive, ...onPages];
    const what = [
      q.words.length > 0 ? `"${q.words.join(' ')}"` : null,
      q.g ? `goal "${q.g.label}"` : null,
      q.want !== 'any' ? q.want : null,
    ]
      .filter(Boolean)
      .join(', ');
    const span = q.lo || q.hi ? ` between ${q.lo || 'the start'} and ${q.hi || 'now'}` : '';
    if (hits.length === 0)
      return `Nothing matches ${what}${span}${q.dated && q.scope !== 'archive' && q.scope !== 'week' ? ' (page items have no dates, so a date range skips them)' : ''}.`;
    const newest = hits.find(
      (h) => h.place.startsWith('This week') || h.place.startsWith('Week of'),
    );
    return [
      `${hits.length} hit${hits.length === 1 ? '' : 's'} for ${what}${span}: ${inWeek.length} this week, ${inArchive.length} in past weeks, ${onPages.length} on pages.`,
      ...(newest ? [`Last touched: ${newest.place} — ${describe(newest.block)}.`] : []),
      ...hitLines(hits.slice(0, q.max)),
      ...(hits.length > q.max
        ? [`… and ${hits.length - q.max} more; raise limit or narrow the search.`]
        : []),
    ].join('\n');
  },
};
