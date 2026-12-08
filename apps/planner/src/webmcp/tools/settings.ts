// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { DEFAULT_DAY_HOURS } from '../../capacity';
import { ACCENTS } from '../../components/Sidebar';
import { goalsPages } from '../../goals';
import { useStore } from '../../store';
import { useSync } from '../../sync';
import { GOAL_MARKERS, goalMarkerOf, type Settings, type Theme } from '../../types';
import { isSaid, str, toolError, type ToolSpec } from '../spec';

const THEMES: Record<string, Theme> = {
  light: 'light',
  auto: 'system',
  system: 'system',
  dark: 'dark',
};

function themeChange(t: string): string | undefined {
  if (!t) return undefined;
  if (!THEMES[t]) throw toolError('theme must be light, auto, or dark.');
  useStore.getState().setTheme(THEMES[t]);
  return `theme ${t}`;
}

function accentChange(a: string): string | undefined {
  if (!a) return undefined;
  const preset = ACCENTS.find((p) => p.id === a);
  if (preset) useStore.getState().setAccent(preset.id);
  else if (/^#[0-9a-f]{6}$/.test(a)) useStore.getState().setAccent(a);
  else
    throw toolError(
      `accent must be one of ${ACCENTS.map((p) => p.id).join(', ')}, or a hex colour like #5b979f.`,
    );
  return `accent ${a}`;
}

function lookChange(l: string): string | undefined {
  if (!l) return undefined;
  if (l !== 'house' && l !== 'clean' && l !== 'modern')
    throw toolError('look must be house, clean or modern.');
  useStore.getState().setLook(l);
  return `${l} look`;
}

function meetingTimesChange(mt: string): string | undefined {
  if (!mt) return undefined;
  if (mt !== 'shown' && mt !== 'hidden') throw toolError('meeting_times must be shown or hidden.');
  useStore.getState().setHideMeetingTimes(mt === 'hidden');
  return `meeting times ${mt}`;
}

function goalLabelsChange(g: string): string | undefined {
  if (!g) return undefined;
  const marker = GOAL_MARKERS.find((m) => m.id === g);
  if (!marker) throw toolError('goal_labels must be tag, plain, dot, or none.');
  useStore.getState().setGoalMarker(marker.id);
  return `goal labels ${marker.id}`;
}

function weekdayHoursChange(hours: unknown): string | undefined {
  if (hours === undefined || hours === null || hours === '') return undefined;
  const h = Number(hours);
  if (!Number.isFinite(h) || h < 0 || h > 16)
    throw toolError('weekday_hours must be a number from 1 to 16, or 0 for the default.');
  useStore.getState().setDayHours(h > 0 ? h : undefined);
  return h > 0 ? `${h} hours in a weekday` : `the default ${DEFAULT_DAY_HOURS} hours in a weekday`;
}

function checkedOffChange(c: string): string | undefined {
  if (!c) return undefined;
  const rise = /^(rise|rises|top|rises to the top)$/.test(c);
  if (!rise && !/^(stay|stays|stays put|put)$/.test(c))
    throw toolError('checked_off must be "stays put" or "rises to the top".');
  useStore.getState().setDoneToTop(rise);
  return `checked-off to-dos ${rise ? 'rise to the top' : 'stay put'}`;
}

/** The setting as an agent reads it: lower case, without the spaces around it. */
const setting = (v: unknown) => str(v).trim().toLowerCase();

const CLOUD_SYNC = {
  unconfigured: 'not set up',
  'signed-out': 'signed out',
  syncing: 'on, syncing',
  synced: 'on',
  error: 'on, with an error',
};

const coverOf = (s: Settings) => {
  if (s.coverHidden) return 'hidden';
  return s.cover ? 'a photo' : 'the placeholder art';
};

export const setAppearanceTool: ToolSpec = {
  name: 'set_appearance',
  description:
    'Change how the planner looks: light, auto or dark theme; the accent colour (iris, teal, green, amber, rose, graphite, or any hex colour); the look, house (the default: umber on paper, the material of the house this planner lives in), clean (the paper design) or modern (tonal, dark-first); and whether imported meetings show their times. Set one or several at once.',
  inputSchema: {
    type: 'object',
    properties: {
      theme: { type: 'string', enum: ['light', 'auto', 'dark'], description: 'Colour theme.' },
      accent: {
        type: 'string',
        description:
          'Accent colour: a preset name (iris, teal, green, amber, rose, graphite) or a hex colour like #5b979f.',
      },
      look: {
        type: 'string',
        enum: ['house', 'clean', 'modern'],
        description:
          "The look: house (the default: the material of Danny's house), clean or modern.",
      },
      meeting_times: {
        type: 'string',
        enum: ['shown', 'hidden'],
        description: 'Whether imported meetings show their start time ahead of the title.',
      },
    },
  },
  execute: ({ theme, accent, look, meeting_times }) => {
    // In this order: a bad one stops the call, with the ones before it already made.
    const changes = [
      themeChange(setting(theme)),
      accentChange(setting(accent)),
      lookChange(setting(look)),
      meetingTimesChange(setting(meeting_times)),
    ].filter(isSaid);
    if (changes.length === 0)
      throw toolError('Say what to change: theme, accent, look, or meeting_times.');
    return `Appearance updated: ${changes.join(', ')}.`;
  },
};

export const getSettingsTool: ToolSpec = {
  name: 'get_settings',
  description:
    'Every setting in Settings: theme, accent, look, meeting times, goal labels, weekday capacity, where checked-off to-dos go, the goals page, the cover, and which connections (calendar sync, cloud sync, voice & chat) are set up. Read-only; never returns keys.',
  inputSchema: { type: 'object', properties: {} },
  annotations: { readOnlyHint: true },
  execute: () => {
    const { data } = useStore.getState();
    const s = data.settings;
    const accent = ACCENTS.find((a) => a.id === s.accent);
    const goalPages = goalsPages(data).map((l) => l.name);
    const theme = s.theme === 'system' ? 'auto' : s.theme;
    return [
      `Theme: ${theme}`,
      `Accent: ${accent ? accent.id : s.accent}`,
      `Look: ${s.look ?? 'house'}`,
      `Meeting times: ${s.hideMeetingTimes ? 'hidden' : 'shown'}`,
      `Goal labels: ${goalMarkerOf(s.goalMarker)}`,
      `Capacity: ${s.dayHours ?? DEFAULT_DAY_HOURS} hours of work in a weekday`,
      `Checked off: ${s.doneToTop ? 'rises to the top' : 'stays put'}`,
      `Goals ${goalPages.length > 1 ? 'pages' : 'page'}: ${goalPages.length > 0 ? goalPages.join(', ') : 'none (goals are off)'}`,
      `Cover: ${coverOf(s)}`,
      `Calendar sync: ${s.calendar ? s.calendar.provider : 'off'}`,
      `Cloud sync: ${CLOUD_SYNC[useSync.getState().status]}`,
      `Voice & chat: ${s.geminiKey ? 'on' : 'off'}`,
    ].join('\n');
  },
};

export const setPreferencesTool: ToolSpec = {
  name: 'set_preferences',
  description:
    "Change the planner's working preferences: how linked items show their goal (tag, plain, dot, or none), how many hours of work a weekday holds for the capacity readout, and whether a checked-off to-do rises to the top of its list or stays put. Set one or several at once. Appearance settings live in set_appearance.",
  inputSchema: {
    type: 'object',
    properties: {
      goal_labels: {
        type: 'string',
        enum: ['tag', 'plain', 'dot', 'none'],
        description: 'How an item shows the goal it is linked to.',
      },
      weekday_hours: {
        type: 'number',
        description:
          'Hours of work a weekday holds, 1 to 16; omit to leave as is, or pass 0 to go back to the default.',
      },
      checked_off: {
        type: 'string',
        enum: ['stays put', 'rises to the top'],
        description: 'Where a to-do goes when it is checked off.',
      },
    },
  },
  execute: ({ goal_labels, weekday_hours, checked_off }) => {
    // In this order: a bad one stops the call, with the ones before it already made.
    const changes = [
      goalLabelsChange(setting(goal_labels)),
      weekdayHoursChange(weekday_hours),
      checkedOffChange(setting(checked_off)),
    ].filter(isSaid);
    if (changes.length === 0)
      throw toolError('Say what to change: goal_labels, weekday_hours, or checked_off.');
    return `Preferences updated: ${changes.join(', ')}.`;
  },
};

export const openSettingsTool: ToolSpec = {
  name: 'open_settings',
  description:
    "Open Settings for the user, or one of its connection panels: calendar sync (Google or Outlook sign-in), cloud sync (sign in by email), or voice & chat (the assistant's key). Signing in and keys are done by the user in the panel; this only opens it.",
  inputSchema: {
    type: 'object',
    properties: {
      panel: {
        type: 'string',
        enum: ['settings', 'calendar', 'sync', 'voice'],
        description: 'Which panel; omit for the Settings drawer itself.',
      },
    },
  },
  execute: ({ panel }) => {
    const store = useStore.getState();
    const p = str(panel).trim().toLowerCase() || 'settings';
    // The guide is a view, not a panel: one tool opens it.
    if (p === 'help' || p === 'guide')
      throw toolError('The guide opens with open_view: { view: "guide" }.');
    if (p !== 'settings' && p !== 'calendar' && p !== 'sync' && p !== 'voice')
      throw toolError('panel must be settings, calendar, sync, or voice.');
    store.requestPanel(p);
    const names = {
      settings: 'Settings',
      calendar: 'Calendar sync',
      sync: 'Sync',
      voice: 'Voice & chat',
    } as const;
    return `Opened ${names[p]}.${p === 'settings' ? '' : ' The user finishes signing in there.'}`;
  },
};
