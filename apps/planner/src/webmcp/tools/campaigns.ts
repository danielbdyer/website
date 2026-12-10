// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { minedSources, mineIdeas, SOURCE_FIELD, type Candidate } from '../../mine';
import { isCommitted, planCampaign, PLATFORMS_FIELD, stateOf, STATUS_FIELD } from '../../social';
import { newBlock, useStore } from '../../store';
import type { Block, List } from '../../types';
import { toISODate } from '../../week';
import {
  beatKey,
  campaignLines,
  currentList,
  fmtPostDay,
  placeCampaign,
  postDate,
  resolvePlatforms,
  socialPage,
  suggestPlatform,
} from '../posts';
import { csv, str, toolError, type Args, type ToolSpec } from '../spec';
import { esc, ID_PREFIX_MIN, shortId } from '../words';

type Suggest = (c: Candidate) => string | undefined;

/** Lists the mined candidates, numbered, each with its suggested platform. */
function minedList(shown: Candidate[], all: Candidate[], span: string, suggest: Suggest): string {
  return [
    `${shown.length} things you could post about, from ${span}:`,
    ...shown.map((c, i) => {
      const p = suggest(c);
      return `${i + 1}. "${c.text}" · ${c.source}${p ? ` · ${p}` : ''} (id ${shortId(c.id)})`;
    }),
    ...(all.length > shown.length
      ? [`${all.length - shown.length} more behind these; raise limit to see them.`]
      : []),
    'Nothing is filed yet. Offer the user a hook for each, then call again with confirmed: true and picks (number or id, with text and platforms if reworded) for the ones they want.',
  ].join('\n');
}

/** Finds the candidate a pick names: by its number in the list, its id, or the start of its id. */
function resolvePick(key: string, shown: Candidate[], all: Candidate[]): Candidate {
  const n = Number(key);
  if (key && Number.isInteger(n) && n >= 1 && n <= shown.length) return shown[n - 1];
  const c =
    all.find((x) => x.id === key) ??
    (key.length >= ID_PREFIX_MIN ? all.find((x) => x.id.startsWith(key.toLowerCase())) : undefined);
  if (!c)
    throw toolError(
      `"${key}" is not in the list. Use a number from 1 to ${shown.length}, or an id the list shows. Nothing was filed.`,
    );
  return c;
}

/** Adds one picked candidate to Ideas, with a note on where it came from. Returns a description of it. */
function fileIdea(list: List, c: Candidate, w: Args, suggest: Suggest): string {
  const text = str(w.text).trim() || c.text;
  const platform = (str(w.platforms).trim() || suggest(c)) ?? '';
  const ids = platform ? resolvePlatforms(list, platform) : [];
  const block: Block = {
    ...newBlock('bullet', esc(text)),
    fields: { [PLATFORMS_FIELD]: ids.join(','), [STATUS_FIELD]: 'idea', [SOURCE_FIELD]: c.id },
    children: [c.note, ...c.lines].map((l) => newBlock('text', esc(l))),
  };
  useStore
    .getState()
    .insertBlocks({ kind: 'list', listId: list.id }, undefined, [block], undefined, false);
  return `"${text}"${platform ? ` [${platform}]` : ''} (id ${shortId(block.id)})`;
}

export const mineIdeasTool: ToolSpec = {
  name: 'mine_ideas',
  description:
    'Find things worth posting about in what the planner already knows: to-dos finished this week and the weeks before, journal lines, and goals that moved, weightiest first (a goal, an estimate, notes), each with a platform to suggest. Without confirmed it only lists them: offer the user a hook for each, then call again with confirmed: true and picks to file the chosen ones into Ideas on the social page, each with a note on where it came from.',
  inputSchema: {
    type: 'object',
    properties: {
      page: {
        type: 'string',
        description: 'The social media page. Optional when there is only one.',
      },
      weeks: {
        type: 'number',
        description:
          'How many past weeks to look back over besides this one. Defaults to 3, at most 12.',
      },
      limit: { type: 'number', description: 'How many to list. Defaults to 8, at most 15.' },
      picks: {
        type: 'array',
        description: 'With confirmed: the ones to file, in order.',
        items: {
          type: 'object',
          properties: {
            pick: { type: 'string', description: 'The number or the id from the list.' },
            text: {
              type: 'string',
              description: 'The idea reworded as a hook. Defaults to the listed text.',
            },
            platforms: {
              type: 'string',
              description: 'Comma-separated platform names. Defaults to the suggestion.',
            },
          },
          required: ['pick'],
        },
      },
      confirmed: {
        type: 'boolean',
        description: 'true to file the picks. Leave it out to get the list first.',
      },
    },
  },
  annotations: { consequentialHint: true },
  execute: ({ page, weeks, limit, picks, confirmed }) => {
    const list = socialPage(str(page));
    const back = str(weeks).trim() === '' ? 3 : Number(weeks);
    if (!Number.isInteger(back) || back < 0 || back > 12)
      throw toolError('weeks must be a whole number from 0 to 12.');
    const max = str(limit).trim() === '' ? 8 : Number(limit);
    if (!Number.isInteger(max) || max < 1 || max > 15)
      throw toolError('limit must be a whole number from 1 to 15.');
    const today = toISODate(new Date());
    const all = mineIdeas(useStore.getState().data, {
      weeks: back,
      used: minedSources(currentList(list.id)),
    });
    const shown = all.slice(0, max);
    const span = back ? `this week and the ${back === 1 ? 'one' : back} before it` : 'this week';
    if (shown.length === 0)
      throw toolError(
        `Nothing to mine from ${span}: no finished to-dos, journal lines or goal progress that ${list.name} has not already turned into an idea. Try more weeks.`,
      );
    const suggest = (c: Candidate) => suggestPlatform(list, c, today);
    if (confirmed !== true) return minedList(shown, all, span, suggest);

    const wanted = Array.isArray(picks) ? (picks as Args[]) : [];
    if (wanted.length === 0)
      throw toolError(
        'With confirmed, say which to file: picks: [{ pick: "1" }, …], using the numbers or ids from the list.',
      );
    // Every pick is matched before any is filed, so either all are filed or none are.
    const chosen = new Map<string, { c: Candidate; w: Args }>();
    for (const w of wanted) {
      const c = resolvePick(str(w.pick).trim(), shown, all);
      if (!chosen.has(c.id)) chosen.set(c.id, { c, w });
    }
    const filed = [...chosen.values()].map(({ c, w }) => fileIdea(list, c, w, suggest));
    return `Filed ${filed.length} into Ideas on ${list.name}: ${filed.join('; ')}. Each has a note on where it came from.`;
  },
};

export const planCampaignTool: ToolSpec = {
  name: 'plan_campaign',
  description:
    'Plan the posts around an event on a social media page, such as a talk or a launch: an announcement two weeks before, a teaser a week before, a post on the day, a recap two days after, and a write-up a week after on a newsletter platform. Each is added as a draft on a working day with a note on its role. Without confirmed it only describes the plan: read it back, ask, then call again with confirmed: true.',
  inputSchema: {
    type: 'object',
    properties: {
      event: {
        type: 'string',
        description: 'What it is for, as the user says it, e.g. "the WebMCP talk at JSConf".',
      },
      date: {
        type: 'string',
        description: 'The event day: YYYY-MM-DD, today, tomorrow, or a weekday name.',
      },
      page: {
        type: 'string',
        description: 'The social media page. Optional when there is only one.',
      },
      platforms: {
        type: 'string',
        description:
          'Comma-separated platform names. Defaults to every platform on the page; newsletter-like ones get the write-up.',
      },
      beats: {
        type: 'string',
        description:
          'Comma-separated subset of announce, teaser, day-of, recap, newsletter. Defaults to all five.',
      },
      details: {
        type: 'string',
        description: 'A line kept under every post, such as the link or the venue. Optional.',
      },
      confirmed: {
        type: 'boolean',
        description: 'true to add the drafts. Leave it out to get the plan read back first.',
      },
    },
    required: ['event', 'date'],
  },
  annotations: { consequentialHint: true },
  execute: ({ event, date, page, platforms, beats, details, confirmed }) => {
    const list = socialPage(str(page));
    const what = str(event).trim();
    if (!what)
      throw toolError('Say what the campaign is for, such as "the WebMCP talk at JSConf".');
    const when = str(date).trim();
    if (!when)
      throw toolError('Say the event day: YYYY-MM-DD, today, tomorrow, or a weekday name.');
    if (/\b(room|open|none)\b/i.test(when))
      throw toolError(
        'The event needs a real day: YYYY-MM-DD, today, tomorrow, or a weekday name.',
      );
    const today = toISODate(new Date());
    const eventDay = postDate(when, list, newBlock('bullet'));
    const names = str(platforms).trim()
      ? csv(str(platforms))
      : (currentList(list.id).tags ?? []).map((t) => t.name);
    if (names.length === 0)
      throw toolError(
        `${list.name} has no platforms yet. Name them, e.g. platforms: "X, LinkedIn, Substack".`,
      );
    const keys = str(beats).trim() ? csv(str(beats)).map(beatKey) : undefined;
    const plan = planCampaign({
      event: what,
      date: eventDay,
      today,
      platforms: names,
      beats: keys,
    });
    if (plan.posts.length === 0)
      throw toolError(
        `Nothing left to plan: ${plan.skipped.join('; ')}. For something that has passed, add a recap with add_post.`,
      );
    const busy = plan.posts.filter((p) =>
      (list.schedule?.[p.date] ?? []).some((b) => isCommitted(stateOf(b, p.date, today))),
    );

    if (confirmed !== true) {
      return [
        `Campaign for "${what}" on ${fmtPostDay(eventDay)}: ${plan.posts.length} drafts on ${list.name}.`,
        ...campaignLines(plan),
        ...(plan.skipped.length > 0 ? [`Left out: ${plan.skipped.join('; ')}.`] : []),
        ...(busy.length > 0
          ? [
              `Already posting those days: ${busy.map((p) => fmtPostDay(p.date)).join(', ')}; the drafts would be added alongside the posts already there.`,
            ]
          : []),
        'Nothing is added yet. Read this back, adjust the date, platforms or beats if needed, then call again with confirmed: true.',
      ].join('\n');
    }

    const added = placeCampaign(list, what, plan, names, str(details).trim());
    return `Added ${added.length} drafts for "${what}" on ${list.name}: ${added.join('; ')}. Each has a note on its role. Write the text with edit_item; edit_post marks a post scheduled or moves it.`;
  },
};
