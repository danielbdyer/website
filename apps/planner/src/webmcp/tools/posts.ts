// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import {
  awaiting,
  PLATFORMS_FIELD,
  stageOf,
  STAGES,
  stateOf,
  STATUS_FIELD,
  withStage,
  type Placed,
  type Stage,
} from '../../social';
import { newBlock, useStore, type BlockRef, type Loc } from '../../store';
import type { Block, List } from '../../types';
import { toISODate } from '../../week';
import {
  currentList,
  findPost,
  fmtPostDay,
  OFF_CALENDAR,
  platformNames,
  postDate,
  resolvePlatforms,
  socialPage,
} from '../posts';
import { csv, isSaid, str, toolError, type ToolSpec } from '../spec';
import { esc, plain, shortId } from '../words';

const isStage = (s: string) => (STAGES as readonly string[]).includes(s);

/** "an idea", "a draft", or the stage itself. */
function asStage(stage: Stage): string {
  if (stage === 'idea') return 'an idea';
  return stage === 'draft' ? 'a draft' : stage;
}

/** Moves a post onto a day or off the calendar, or changes its stage where it stands; what it did, in words. */
function placePost(list: List, p: Placed, s: string, d: string): string | undefined {
  const store = useStore.getState();
  const ref: BlockRef = { id: p.block.id, loc: p.loc };
  if (d && OFF_CALENDAR.test(d)) {
    if (s === 'scheduled' || s === 'posted')
      throw toolError(`A ${s} post lives on a day. Give it a date, or make it an idea or a draft.`);
    const lane = (s || stageOf(p.block, false)) as Stage;
    if (p.date)
      store.moveMany([ref], { kind: 'list', listId: list.id }, undefined, undefined, (b) =>
        withStage(b, lane),
      );
    else if (s) store.updateBlock(p.loc, p.block.id, withStage(p.block, lane));
    return `off the calendar, ${lane === 'idea' ? 'in Ideas' : 'in Drafts'}`;
  }
  if (d) {
    const to = postDate(d, list, p.block);
    const keep = (s || stageOf(p.block, !!p.date)) as Stage;
    if (to !== p.date)
      store.moveMany(
        [ref],
        { kind: 'schedule', listId: list.id, date: to },
        undefined,
        undefined,
        (b) => withStage(b, keep),
      );
    else if (s) store.updateBlock(p.loc, p.block.id, withStage(p.block, keep));
    return `${keep} on ${fmtPostDay(to)}`;
  }
  if (!s) return undefined;
  if ((s === 'scheduled' || s === 'posted') && !p.date)
    throw toolError(
      `"${plain(p.block.text)}" is not on a day yet. Give it a date too, or make it an idea or a draft.`,
    );
  store.updateBlock(p.loc, p.block.id, withStage(p.block, s as Stage));
  return s;
}

/** Gives a post the platforms named, in place of the ones it had; what it is for now, in words. */
function platformsChange(list: List, p: Placed, platforms: unknown): string {
  const ids = resolvePlatforms(list, str(platforms));
  const now = findPost(currentList(list.id), p.block.id);
  const fields = { ...now.block.fields, [PLATFORMS_FIELD]: ids.join(',') };
  useStore.getState().updateBlock(now.loc, now.block.id, { fields });
  const names = platformNames(currentList(list.id), { ...now.block, fields });
  return names ? `for ${names}` : 'with no platform';
}

export const addPostTool: ToolSpec = {
  name: 'add_post',
  description:
    'Add a post to a social media page. Without a date it goes into the Ideas or Drafts lane; with a date it sits on that day at its stage, so an idea or a draft can be pencilled onto a day while a scheduled post is one meant to go out. Platforms are named the way the page shows them (X, LinkedIn…); new names are added. Notes go under the post.',
  inputSchema: {
    type: 'object',
    properties: {
      text: {
        type: 'string',
        description: 'The post, or the idea for one, as the user phrased it.',
      },
      page: {
        type: 'string',
        description: 'The social media page. Optional when there is only one.',
      },
      stage: {
        type: 'string',
        enum: ['idea', 'draft', 'scheduled', 'posted'],
        description: 'Defaults to idea without a date, scheduled with one (posted for a past day).',
      },
      date: {
        type: 'string',
        description:
          'The day: YYYY-MM-DD, today, tomorrow, a weekday name, or "next day with room" under the platform targets.',
      },
      platforms: {
        type: 'string',
        description: 'Comma-separated platform names, e.g. "X, LinkedIn".',
      },
      notes: {
        type: 'string',
        description: 'Lines to keep under the post: the angle, a draft, links. One per line.',
      },
    },
    required: ['text'],
  },
  execute: (a) => {
    const list = socialPage(str(a.page));
    const text = str(a.text).trim();
    if (!text) throw toolError('Give the post some text.');
    const stageIn = str(a.stage).trim().toLowerCase();
    if (stageIn && !isStage(stageIn))
      throw toolError('stage must be idea, draft, scheduled, or posted.');
    const ids = str(a.platforms).trim() ? resolvePlatforms(list, str(a.platforms)) : [];
    const notes = str(a.notes)
      .split('\n')
      .flatMap((l) => (l.trim() ? [l.trim()] : []));
    const draft: Block = {
      ...newBlock('bullet', esc(text)),
      fields: { [PLATFORMS_FIELD]: ids.join(','), [STATUS_FIELD]: 'idea' },
      ...(notes.length > 0 ? { children: notes.map((l) => newBlock('text', esc(l))) } : {}),
    };
    const today = toISODate(new Date());
    const dateIn = str(a.date).trim();
    const date = dateIn && !OFF_CALENDAR.test(dateIn) ? postDate(dateIn, list, draft) : undefined;
    const stage = (stageIn || (date ? (date < today ? 'posted' : 'scheduled') : 'idea')) as Stage;
    if (!date && (stage === 'scheduled' || stage === 'posted'))
      throw toolError(`A ${stage} post needs a day. Give a date, or make it an idea or a draft.`);
    const block: Block = { ...draft, fields: { ...draft.fields, [STATUS_FIELD]: stage } };
    const loc: Loc = date
      ? { kind: 'schedule', listId: list.id, date }
      : { kind: 'list', listId: list.id };
    useStore.getState().insertBlocks(loc, undefined, [block], undefined, false);
    const names = platformNames(currentList(list.id), block);
    const where = date ? `on ${fmtPostDay(date)}` : `in ${stage === 'idea' ? 'Ideas' : 'Drafts'}`;
    return `Added "${text}" as ${asStage(stage)}${names ? ` for ${names}` : ''} ${where}${notes.length > 0 ? `, with ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : ''} (id ${shortId(block.id)}).`;
  },
};

export const editPostTool: ToolSpec = {
  name: 'edit_post',
  description:
    'Change a post on a social media page: its stage (idea, draft, scheduled, posted), its platforms, or the day it sits on; a date of "none" takes it off the calendar back to its lane. A past post asking "did it go out?" is answered with stage posted, or given a new day when it did not. The words themselves change with edit_item.',
  inputSchema: {
    type: 'object',
    properties: {
      post: { type: 'string', description: 'The post, by text or the id from get_items.' },
      page: {
        type: 'string',
        description: 'The social media page. Optional when there is only one.',
      },
      stage: {
        type: 'string',
        enum: ['idea', 'draft', 'scheduled', 'posted'],
        description: 'Scheduled and posted need the post on a day.',
      },
      date: {
        type: 'string',
        description:
          'YYYY-MM-DD, today, tomorrow, a weekday name, "next day with room", or "none" to take it off the calendar.',
      },
      platforms: {
        type: 'string',
        description:
          'Comma-separated platform names; replaces the current ones. Empty clears them.',
      },
    },
    required: ['post'],
  },
  execute: ({ post, page, stage, date, platforms }) => {
    const list = socialPage(str(page));
    const p = findPost(list, str(post));
    const text = plain(p.block.text);
    const s = str(stage).trim().toLowerCase();
    if (s && !isStage(s)) throw toolError('stage must be idea, draft, scheduled, or posted.');
    const d = str(date).trim();
    const hasPlatforms = platforms !== undefined && platforms !== null;
    if (!s && !d && !hasPlatforms)
      throw toolError('Say what to change: stage, date, or platforms.');
    // In this order: the post is placed first, then given its platforms where it now stands.
    const changes = [
      placePost(list, p, s, d),
      hasPlatforms ? platformsChange(list, p, platforms) : undefined,
    ].filter(isSaid);
    return `"${text}" is now ${changes.join(', ')}.`;
  },
};

export const confirmPostsTool: ToolSpec = {
  name: 'confirm_posts',
  description:
    'Mark posts whose day has passed as posted, answering the "did it go out?" they ask on a social media page: scheduled posts and drafts that were pencilled onto a day alike. Every one of them, only the ones named, or all but the ones named. A post that did not go out keeps asking until edit_post gives it a new day or takes it back to a lane.',
  inputSchema: {
    type: 'object',
    properties: {
      page: {
        type: 'string',
        description: 'The social media page. Optional when there is only one.',
      },
      posts: {
        type: 'string',
        description: 'Comma-separated posts (text or id) to confirm. Leave out for all of them.',
      },
      except: {
        type: 'string',
        description: 'Comma-separated posts that did not go out; they stay unconfirmed.',
      },
    },
  },
  execute: ({ page, posts, except }) => {
    const list = socialPage(str(page));
    const today = toISODate(new Date());
    const late = awaiting(list, today);
    if (late.length === 0)
      return `Nothing to confirm on ${list.name}: every post whose day has passed is marked posted.`;
    const findPosts = (text: string) => csv(text).map((n) => findPost(list, n));
    const only = str(posts).trim() ? findPosts(str(posts)) : undefined;
    const skip = new Set(findPosts(str(except)).map((p) => p.block.id));
    for (const p of only ?? []) {
      if (!late.some((l) => l.block.id === p.block.id))
        throw toolError(
          `"${plain(p.block.text)}" is not waiting to be confirmed: it is ${p.date ? stateOf(p.block, p.date, today) : 'in a lane'}.`,
        );
    }
    const chosen = (only ?? late).filter((p) => !skip.has(p.block.id));
    if (chosen.length === 0) throw toolError('Every post named was excepted, so nothing changed.');
    useStore.getState().setFieldsMany(
      chosen.map((p) => ({ id: p.block.id, loc: p.loc })),
      { [STATUS_FIELD]: 'posted' },
    );
    const left = late.filter((p) => !chosen.some((c) => c.block.id === p.block.id));
    const done = chosen
      .map(
        (p) =>
          `"${plain(p.block.text)}" (${p.date}${stateOf(p.block, p.date!, today) === 'lapsed' ? ', was a draft' : ''})`,
      )
      .join(', ');
    return `Marked ${chosen.length === 1 ? '' : `${chosen.length} `}as posted: ${done}.${left.length > 0 ? ` Still asking: ${left.map((p) => `"${plain(p.block.text)}" (${p.date})`).join(', ')}.` : ''}`;
  },
};

export const setTargetTool: ToolSpec = {
  name: 'set_target',
  description:
    'Set how many posts a week a platform aims for on a social media page; the calendar counts scheduled and posted ones against it week by week. A platform the page has not seen yet is added. A target of 0 clears it.',
  inputSchema: {
    type: 'object',
    properties: {
      platform: {
        type: 'string',
        description: 'The platform, as the page names it (X, LinkedIn, Substack…).',
      },
      target: { type: 'number', description: 'Posts a week to aim for; 0 clears the target.' },
      page: {
        type: 'string',
        description: 'The social media page. Optional when there is only one.',
      },
    },
    required: ['platform', 'target'],
  },
  execute: ({ platform, target, page }) => {
    const list = socialPage(str(page));
    const name = str(platform).trim();
    if (!name) throw toolError('Say which platform.');
    const n = Number(target);
    if (!Number.isInteger(n) || n < 0 || n > 99)
      throw toolError('target must be a whole number of posts a week, 0 to clear it.');
    const [id] = resolvePlatforms(list, name);
    useStore.getState().setTagTarget(list.id, id, n || undefined);
    const shown = currentList(list.id).tags?.find((t) => t.id === id)?.name ?? name;
    return n
      ? `${shown} now aims for ${n} ${n === 1 ? 'post' : 'posts'} a week on ${list.name}.`
      : `${shown} has no weekly target on ${list.name} now.`;
  },
};
