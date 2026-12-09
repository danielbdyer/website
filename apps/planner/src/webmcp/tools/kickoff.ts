// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { goals as goalsOf, goalsPages } from '../../goals';
import { parseKickoffTasks, planKickoff, STARTER_TASKS, type KickoffTask } from '../../kickoff';
import { newBlock, useStore } from '../../store';
import type { AppData, Block, List } from '../../types';
import { toISODate } from '../../week';
import { buildPlanPage, taskLines } from '../boards';
import { isIsoDate } from '../days';
import { pageByName } from '../find';
import { campaignLines, currentList, fmtPostDay, placeCampaign, socialPage } from '../posts';
import { asToolError, csv, str, toolError, type Args, type ToolSpec } from '../spec';
import { esc } from '../words';

const q = (n: string) => `"${n}"`;

/** The page a new launch goal goes on: the one named, the first goals page, or a page called Goals. */
function goalsPageFor(data: AppData, named: string): List | undefined {
  if (named) return pageByName(named);
  return goalsPages(data).at(0) ?? data.lists.find((l) => l.name.toLowerCase() === 'goals');
}

/** The social page the campaign goes on: the one named, or the only one there is. */
function campaignPage(data: AppData, named: string): List | undefined {
  if (named) return socialPage(named);
  const socials = data.lists.filter((l) => l.kind === 'social');
  if (socials.length > 1)
    throw toolError(
      `Which social media page for the campaign? ${socials.map((l) => l.name).join(', ')}. Name it with social, or platforms: "none" to skip the posts.`,
    );
  return socials.at(0);
}

/** A kickoff as asked, checked and planned; nothing is made yet. */
function planLaunch({ name, date, tasks, platforms, social, goals_page }: Args) {
  const what = str(name).trim();
  if (!what) throw toolError('Say what is launching, such as "WebMCP talk".');
  const d = str(date).trim();
  if (!isIsoDate(d)) throw toolError('date must be a day written as YYYY-MM-DD.');
  const today = toISODate(new Date());
  if (d < today) throw toolError(`${d} has passed. A kickoff needs a day still to come.`);
  const { data } = useStore.getState();
  const timelineName = `${what} timeline`;
  for (const n of [what, timelineName])
    if (data.lists.some((l) => l.name.toLowerCase() === n.toLowerCase()))
      throw toolError(`A page called "${n}" already exists. Pick another name for the launch.`);

  // The work: the tasks as given, or the starter set.
  const given = Array.isArray(tasks) ? tasks.length > 0 : !!str(tasks).trim();
  const parsed = asToolError(() =>
    parseKickoffTasks(given ? tasks : STARTER_TASKS, () => crypto.randomUUID()),
  );

  // The goal: one of that name already there is reused; otherwise it goes on a goals page.
  const existingGoal = goalsOf(data).find((g) => g.name.toLowerCase() === what.toLowerCase());
  const goalsPage = existingGoal ? undefined : goalsPageFor(data, str(goals_page).trim());

  // The campaign: on the social page, when there is one and it has platforms.
  const wantNone = /^(none|no|skip)$/i.test(str(platforms).trim());
  const socialList = wantNone ? undefined : campaignPage(data, str(social).trim());
  const named = wantNone ? [] : csv(str(platforms));
  if (named.length > 0 && !socialList)
    throw toolError(
      'There is no social media page for the campaign posts. Create one with create_page (kind social) first, or leave platforms out.',
    );
  // The platforms named, else every platform on the page.
  const platformsOn = (l: List) => (named.length > 0 ? named : (l.tags ?? []).map((t) => t.name));
  const names = socialList ? platformsOn(socialList) : [];

  const kick = asToolError(
    () => planKickoff({ name: what, date: d, today, tasks: parsed, platforms: names }),
    ' Change what those tasks wait for, then try again.',
  );
  return {
    what,
    d,
    timelineName,
    given,
    parsed,
    existingGoal,
    goalsPage,
    wantNone,
    socialList,
    names,
    kick,
  };
}

type Launch = ReturnType<typeof planLaunch>;

function lateLine({ plan }: Launch['kick']): string {
  if (plan.late.length === 0) return '';
  return `Warning: ${q(plan.late[0].name)} would have to start ${plan.late[0].start}, which has passed${plan.late.length > 1 ? ` (${plan.late.length} tasks start in the past)` : ''}. Move the day out or cut estimates.`;
}

function goalLine(l: Launch): string {
  if (l.existingGoal)
    return `Goal ${q(l.existingGoal.label)} is already on ${l.existingGoal.page}, so it is reused.`;
  return `Goal ${q(l.what)} on ${l.goalsPage ? l.goalsPage.name : 'a new page called "Goals"'}, for the week's items to point at.`;
}

function campaignHead(l: Launch): string {
  const { campaign } = l.kick;
  if (campaign && l.socialList)
    return `Campaign on ${l.socialList.name}: ${campaign.posts.length} draft${campaign.posts.length === 1 ? '' : 's'} for ${l.names.join(', ')}`;
  if (l.socialList)
    return `No campaign: ${l.socialList.name} has no platforms yet. Name some with platforms, e.g. "X, LinkedIn".`;
  return l.wantNone
    ? 'No campaign, as asked.'
    : 'No campaign: there is no social media page. Create one with create_page (kind social) to plan the posts.';
}

/** What a kickoff would make, read back before anything is. */
function launchPreview(l: Launch): string {
  const { plan, campaign, cards } = l.kick;
  const n = l.parsed.length;
  const late = lateLine(l.kick);
  return [
    `Kickoff for ${q(l.what)} on ${fmtPostDay(l.d)}. It would make:`,
    `1. Board ${q(l.what)}: ${n} card${n === 1 ? '' : 's'} in To do with estimates and what each waits for${l.given ? '' : ' (a starter set, since no tasks were given; pass tasks to use your own)'}.`,
    `2. ${goalLine(l)}`,
    `3. Timeline ${q(l.timelineName)}: ${n} task${n === 1 ? '' : 's'} working back from ${plan.due}${plan.due !== l.d ? ` (${l.d} is a weekend)` : ''} on working days, starting ${plan.tasks[0].start}.`,
    ...(late ? [`   ${late}`] : []),
    ...(plan.defaulted.length > 0
      ? [`   No estimate on ${plan.defaulted.map(q).join(', ')}: 1 day each.`]
      : []),
    ...taskLines(cards, plan.tasks).map((t) => `   ${t}`),
    `4. ${campaignHead(l)}${campaign ? ':' : ''}`,
    ...(campaign ? campaignLines(campaign).map((c) => `   ${c}`) : []),
    ...(campaign && campaign.skipped.length > 0
      ? [`   Left out: ${campaign.skipped.join('; ')}.`]
      : []),
    'Nothing is made yet. Read this back, adjust the name, day, tasks or platforms if needed, then call again with confirmed: true.',
  ].join('\n');
}

/** The launch's board: its cards in To do, with the fields a plan reads. Its id. */
function makeBoard(what: string, parsed: KickoffTask[]): string {
  const estimate = { id: crypto.randomUUID(), name: 'Estimate', type: 'estimate' as const };
  const depends = { id: crypto.randomUUID(), name: 'Depends on', type: 'depends' as const };
  const cards: Block[] = parsed.map((t) => ({
    id: t.id,
    type: 'text',
    text: esc(t.text),
    fields: {
      ...(t.estimate != null ? { [estimate.id]: String(t.estimate) } : {}),
      ...(t.after.length > 0 ? { [depends.id]: t.after.join(',') } : {}),
    },
  }));
  return useStore.getState().addList(what, 'board', {
    columns: [
      { id: crypto.randomUUID(), name: 'To do', blocks: cards },
      { id: crypto.randomUUID(), name: 'In progress', blocks: [] },
      { id: crypto.randomUUID(), name: 'Done', blocks: [] },
    ],
    cardFields: [
      { id: crypto.randomUUID(), name: 'Assignee', type: 'person' },
      { id: crypto.randomUUID(), name: 'Due', type: 'date' },
      estimate,
      depends,
      { id: crypto.randomUUID(), name: 'Tags', type: 'tags' },
      { id: crypto.randomUUID(), name: 'Description', type: 'text' },
    ],
    tags: [],
  });
}

/** The launch's goal, unless one of its name is there already; the page it is on. */
function makeGoal(l: Launch): string {
  if (l.existingGoal) return l.existingGoal.page;
  const goal = newBlock('goal', esc(l.what));
  if (l.goalsPage)
    useStore
      .getState()
      .insertBlocks({ kind: 'list', listId: l.goalsPage.id }, undefined, [goal], undefined, false);
  else useStore.getState().addList('Goals', 'doc', { items: [goal] });
  return l.goalsPage?.name ?? 'Goals';
}

/** Make it all. Every step lands on the undo stack of this one call, so undo_last takes it back together. */
function makeLaunch(l: Launch): string {
  const { plan, campaign, cards } = l.kick;
  const boardId = makeBoard(l.what, l.parsed);
  const goalWhere = makeGoal(l);
  const page = buildPlanPage(currentList(boardId), plan.tasks, l.timelineName, l.timelineName, {
    boardId,
    due: l.d,
  });
  const added =
    campaign && l.socialList ? placeCampaign(l.socialList, l.what, campaign, l.names, '') : [];
  const n = l.parsed.length;
  const late = lateLine(l.kick);
  return [
    `Set up ${q(l.what)} for ${fmtPostDay(l.d)}: board ${q(l.what)} with ${n} card${n === 1 ? '' : 's'} in To do; goal ${q(l.what)} on ${goalWhere}${l.existingGoal ? ' (already there)' : ''}; timeline ${q(page.name)} with ${n} task${n === 1 ? '' : 's'} working back from ${plan.due}, starting ${plan.tasks[0].start}; ${added.length > 0 ? `${added.length} campaign drafts on ${l.socialList?.name}: ${added.join('; ')}` : 'no campaign posts'}. undo_last takes it all back.`,
    ...(late ? [late] : []),
    ...taskLines(cards, plan.tasks),
  ].join('\n');
}

export const kickoffTool: ToolSpec = {
  name: 'kickoff',
  description:
    "Set up a launch, a talk or any dated project in one go: a board of cards with estimates and what each waits for, a goal the week's items can point at, a timeline worked back from the day, and, when there is a social media page, the campaign posts around it. Pass the pieces of work as tasks, or leave them out for a starter set to edit. Without confirmed it only describes what it would make: read it back, ask, then call again with confirmed: true. One undo_last takes the whole thing back.",
  inputSchema: {
    type: 'object',
    properties: {
      name: {
        type: 'string',
        description:
          'What is launching, e.g. "WebMCP talk". Names the board, the goal and the timeline.',
      },
      date: { type: 'string', description: 'The launch or event day, as YYYY-MM-DD.' },
      tasks: {
        type: 'array',
        description:
          'The pieces of work, in order: each has text, an estimate in working days ("2d", "1w", "4h"; 1 day when unset) and after, the texts of the tasks it waits for, comma-separated. Leave out for a starter set.',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            estimate: { type: 'string' },
            after: { type: 'string' },
          },
          required: ['text'],
        },
      },
      platforms: {
        type: 'string',
        description:
          'Comma-separated platforms for the campaign posts. Defaults to every platform on the social page; "none" skips the campaign.',
      },
      social: {
        type: 'string',
        description: 'The social media page for the campaign. Optional when there is only one.',
      },
      goals_page: {
        type: 'string',
        description:
          'The page to put the goal on. Defaults to the first goals page; with none, a page called "Goals" is made.',
      },
      confirmed: {
        type: 'boolean',
        description: 'true to make it all. Leave it out to get the plan read back first.',
      },
    },
    required: ['name', 'date'],
  },
  annotations: { consequentialHint: true },
  execute: (args) => {
    const launch = planLaunch(args);
    return args.confirmed === true ? makeLaunch(launch) : launchPreview(launch);
  },
};
