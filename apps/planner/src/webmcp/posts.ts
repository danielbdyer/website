// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Candidate } from '../mine';
import {
  BEAT_KEYS,
  laneBlocks,
  NEWSLETTER_LIKE,
  nextDayWithRoom,
  pageCounts,
  platformIds,
  PLATFORMS_FIELD,
  postsToConfirm,
  scheduledPosts,
  stageOf,
  stateOf,
  STATUS_FIELD,
  weekCounts,
  weekTally,
  type BeatKey,
  type CampaignPlan,
  type PlacedPost,
} from '../social';
import { newBlock, useStore, type Loc } from '../store';
import type { Block, List } from '../types';
import { dayDate, formatWeekRange, parseISODate, toISODate, weekStart } from '../week';
import { isIsoDate } from './days';
import { pageByName } from './find';
import { csv, firstHits, toolError } from './spec';
import { esc, plain, shortId } from './words';

/* ————— social pages: posts in two lanes and on days ————— */

export const socialPage = (name: string) => pageByName(name, 'social');

export const currentList = (id: string): List =>
  useStore.getState().data.lists.find((l) => l.id === id)!;

export const platformNames = (list: List, b: Block): string =>
  platformIds(b)
    .flatMap((id) => {
      const name = list.tags?.find((t) => t.id === id)?.name;
      return name ? [name] : [];
    })
    .join(', ');

/** Converts platform names to tag ids, adding a tag for any name the page does not have yet. */
export function resolvePlatforms(list: List, names: string): string[] {
  return csv(names).map((n) => {
    const hit = (currentList(list.id).tags ?? []).find(
      (t) => t.name.toLowerCase() === n.toLowerCase(),
    );
    return hit ? hit.id : useStore.getState().addBoardTag(list.id, n);
  });
}

export const OFF_CALENDAR = /^(none|off|no|lane|lanes|unschedule|unscheduled|remove)$/i;

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

/** Parses a post date: YYYY-MM-DD, today, tomorrow, a weekday (the next one), or "next day with room". */
export function postDate(value: string, list: List, post: Block): string {
  const q = value.trim().toLowerCase();
  const today = toISODate(new Date());
  if (isIsoDate(q)) return q;
  if (q === 'today') return today;
  if (q === 'tomorrow') return toISODate(dayDate(today, 1));
  if (/\b(room|open)\b/.test(q)) return nextDayWithRoom(list, post, today, today);
  const next = q.startsWith('next ');
  const dow = WEEKDAY_INDEX[q.replace(/^next /, '')];
  if (dow !== undefined) {
    const ahead = (dow - new Date().getDay() + 7) % 7;
    return toISODate(dayDate(today, ahead === 0 && next ? 7 : ahead));
  }
  throw toolError(
    'date must be YYYY-MM-DD, today, tomorrow, a weekday name, "next day with room", or "none" to take the post off the calendar.',
  );
}

export const fmtPostDay = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

/** The platforms to choose among: long-form material goes to a newsletter when the page has one. */
function platformPool(tags: NonNullable<List['tags']>, c: Candidate) {
  const letters = tags.filter((t) => NEWSLETTER_LIKE.test(t.name));
  const social = tags.filter((t) => !NEWSLETTER_LIKE.test(t.name));
  if (c.longForm && letters.length > 0) return letters;
  return social.length > 0 ? social : tags;
}

/**
 * The platform to suggest for something mined: long-form material goes to a newsletter when the
 * page has one, the rest to the platform with the most room under its target this week.
 */
export function suggestPlatform(list: List, c: Candidate, today: string): string | undefined {
  const tags = currentList(list.id).tags ?? [];
  if (tags.length === 0) return undefined;
  const counts = weekCounts(list, weekStart(), today);
  const room = (t: { id: string; target?: number }) => (t.target ?? 0) - (counts.get(t.id) ?? 0);
  return platformPool(tags, c).toSorted((a, b) => room(b) - room(a))[0].name;
}

/** The campaign's beats, one numbered line each. */
export const campaignLines = (plan: CampaignPlan): string[] =>
  plan.posts.map(
    (p, i) =>
      `${i + 1}. ${p.label} · ${fmtPostDay(p.date)} · ${p.platforms.join(', ')}: "${p.text}"`,
  );

/**
 * Adds a campaign's posts to the page as drafts, each with a note on its role and `extra` under it.
 * Returns one line per post.
 */
export function placeCampaign(
  list: List,
  what: string,
  plan: CampaignPlan,
  names: string[],
  extra: string,
): string[] {
  const ids = resolvePlatforms(list, names.join(','));
  const idOf = new Map(names.map((n, i) => [n.toLowerCase(), ids[i]]));
  return plan.posts.map((p) => {
    const notes = [
      newBlock('text', esc(`${p.label}, for ${what}: ${p.note}`)),
      ...(extra ? [newBlock('text', esc(extra))] : []),
    ];
    const platforms = p.platforms.flatMap((n) => {
      const id = idOf.get(n.toLowerCase());
      return id ? [id] : [];
    });
    const block: Block = {
      ...newBlock('bullet', esc(p.text)),
      fields: { [PLATFORMS_FIELD]: platforms.join(','), [STATUS_FIELD]: 'draft' },
      children: notes,
    };
    useStore
      .getState()
      .insertBlocks(
        { kind: 'schedule', listId: list.id, date: p.date },
        undefined,
        [block],
        undefined,
        false,
      );
    return `${p.label} ${fmtPostDay(p.date)} (id ${shortId(block.id)})`;
  });
}

/** How a beat may be spelled, and the beat it means. */
const BEAT_SPELLINGS: [RegExp, BeatKey][] = [
  [/^announc/, 'announce'],
  [/^teas/, 'teaser'],
  [/^day(-of)?$/, 'day-of'],
  [/^recap/, 'recap'],
  [/^(newsletter|write-?up|long-?form)$/, 'newsletter'],
];

/** "day of", "write-up", "announcement" and the like → the beat they mean. */
export function beatKey(raw: string): BeatKey {
  const q = raw
    .trim()
    .toLowerCase()
    .replaceAll(/[\s_]+/g, '-');
  const key = BEAT_SPELLINGS.find(([spelling]) => spelling.test(q))?.[1] ?? q;
  if (!(BEAT_KEYS as readonly string[]).includes(key))
    throw toolError(`"${raw.trim()}" is not a beat. Choose from ${BEAT_KEYS.join(', ')}.`);
  return key as BeatKey;
}

/** Finds a post by text or id, in a lane or on a date. */
export function findPost(list: List, query: string): PlacedPost {
  const q = query.trim();
  if (!q) throw toolError('Say which post, by its text or the id from get_items.');
  const lower = q.toLowerCase();
  const lane: Loc = { kind: 'list', listId: list.id };
  const pool: PlacedPost[] = [
    ...list.items.map((block) => ({ block, loc: lane })),
    ...scheduledPosts(list),
  ];
  const hits = firstHits(
    () => pool.filter((p) => p.block.id === q || p.block.id.startsWith(lower)),
    () => pool.filter((p) => plain(p.block.text).toLowerCase() === lower),
    () => pool.filter((p) => plain(p.block.text).toLowerCase().includes(lower)),
  );
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) {
    const some = hits
      .slice(0, 6)
      .map((p) => `"${plain(p.block.text)}" (${p.date ?? 'in a lane'}, id ${shortId(p.block.id)})`)
      .join('; ');
    throw toolError(
      `"${q}" matches ${hits.length} posts on ${list.name}: ${some}. Use more of the text, or the id.`,
    );
  }
  throw toolError(
    `No post matching "${q}" on ${list.name}. get_items with where "${list.name}" lists them with ids.`,
  );
}

/** `"text" [X, LinkedIn] scheduled, 2 notes (id abc123)`; the state is left out where the lane already says it. */
export function describePost(list: List, p: PlacedPost, today: string, withState = true): string {
  const names = platformNames(list, p.block);
  const raw = p.date ? stateOf(p.block, p.date, today) : stageOf(p.block, false);
  const state = raw === 'lapsed' ? 'draft, day passed' : raw;
  const notes = p.block.children?.length
    ? `, ${p.block.children.length} ${p.block.children.length === 1 ? 'note' : 'notes'}`
    : '';
  return `"${plain(p.block.text) || '(untitled)'}"${names ? ` [${names}]` : ''}${withState ? ` ${state}` : ''}${notes} (id ${shortId(p.block.id)})`;
}

/** One week of a social page, day by day, with each platform's count against its target. */
function socialWeek(list: List, ws: string, today: string): string {
  const tally = weekTally(list, ws, today)
    .flatMap((t) => (t.tag.target ? [`${t.tag.name} ${t.count} of ${t.tag.target}`] : []))
    .join(', ');
  const days = Array.from({ length: 7 }, (_, i) => toISODate(dayDate(ws, i))).filter(
    (d) => (list.schedule?.[d]?.length ?? 0) > 0,
  );
  if (days.length === 0) return `${formatWeekRange(ws)}: nothing yet`;
  const post = (d: string) => (b: Block) =>
    describePost(
      list,
      { block: b, loc: { kind: 'schedule', listId: list.id, date: d }, date: d },
      today,
    );
  const shown = days
    .map((d) => `${d}: ${(list.schedule?.[d] ?? []).map(post(d)).join(' · ')}`)
    .join('; ');
  return `${formatWeekRange(ws)}${tally ? ` (${tally})` : ''}: ${shown}`;
}

/** Lists a social page for an agent: the lanes, posts awaiting confirmation, and five weeks by date. */
export function listSocial(list: List, from?: string): string {
  const today = toISODate(new Date());
  const start = from ? weekStart(parseISODate(from)) : weekStart();
  const { ideas, drafts, posts } = pageCounts(list);
  const platforms = (list.tags ?? [])
    .map((t) => `${t.name}${t.target ? ` (${t.target}/wk)` : ''}`)
    .join(', ');
  const n = (count: number, one: string) => `${count} ${count === 1 ? one : one + 's'}`;
  const head = `${list.name}: ${n(ideas, 'idea')} · ${n(drafts, 'draft')} · ${n(posts, 'post')}. Platforms: ${platforms || '(none yet)'}.`;
  const lanes = (
    [
      ['idea', 'Ideas'],
      ['draft', 'Drafts'],
    ] as const
  ).map(([stage, title]) => {
    const rows = laneBlocks(list, stage);
    return `${title}: ${rows.length > 0 ? rows.map((p) => `${describePost(list, p, today, false)}${p.date ? ` on ${p.date}` : ''}`).join('; ') : '(none)'}`;
  });
  const late = postsToConfirm(list, today);
  const row = (p: PlacedPost) =>
    `${p.date} ${describePost(list, p, today, false)}${stateOf(p.block, p.date!, today) === 'lapsed' ? ' (still a draft)' : ''}`;
  const waiting =
    late.length > 0
      ? [`Day passed, not yet confirmed (did they go out?): ${late.map(row).join('; ')}`]
      : [];
  const weeks = Array.from({ length: 5 }, (_, w) =>
    socialWeek(list, toISODate(dayDate(start, w * 7)), today),
  );
  return [head, ...lanes, ...waiting, ...weeks].join('\n');
}
