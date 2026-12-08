// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { formatMinutes } from '../capacity';
import { useStore } from '../store';
import { DAY_KEYS, type DayKey, type RoutineDay } from '../types';
import { toISODate } from '../week';
import { str, toolError } from './spec';

export const DAY_LABEL: Record<DayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  weekend: 'Weekend',
  notes: 'Notes',
};

export const DAY_BY_NAME: Record<string, DayKey> = {
  monday: 'mon',
  mon: 'mon',
  tuesday: 'tue',
  tue: 'tue',
  tues: 'tue',
  wednesday: 'wed',
  wed: 'wed',
  thursday: 'thu',
  thu: 'thu',
  thur: 'thu',
  thurs: 'thu',
  friday: 'fri',
  fri: 'fri',
  weekend: 'weekend',
  saturday: 'weekend',
  sat: 'weekend',
  sunday: 'weekend',
  sun: 'weekend',
  notes: 'notes',
  note: 'notes',
};

export const DAY_SHORT: Record<DayKey, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  weekend: 'Wknd',
  notes: 'Notes',
};

/** The days of the week in order, Notes left out. */
export const WEEK_ORDER: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend'];

/**
 * The days a routine should come back on, from a list or a comma-separated string of day names.
 * undefined → not given; [] → "weekdays" (Monday to Friday); otherwise the chosen days.
 */
export function parseRoutineDays(input: unknown): RoutineDay[] | undefined {
  const raw = Array.isArray(input) ? input.map(String) : str(input).split(/[,/&+]|\band\b/);
  const names = raw.flatMap((n) => {
    const name = n.trim().toLowerCase();
    return name ? [name] : [];
  });
  if (names.length === 0) return undefined;
  if (
    names.length === 1 &&
    /^(every ?)?weekdays?$|^mon(day)?\s*(to|-|–)\s*fri(day)?$/.test(names[0])
  )
    return [];
  return names.map((n) => {
    const d = DAY_BY_NAME[n];
    if (!d || d === 'notes')
      throw toolError(
        `"${n}" is not a day. Use mon, tue, wed, thu, fri, or weekend; or "weekdays" for Monday to Friday.`,
      );
    return d;
  });
}

export function dayKeyForToday(): DayKey {
  const dow = new Date().getDay();
  return dow === 0 || dow === 6 ? 'weekend' : DAY_KEYS[dow - 1];
}

/** Whether today falls inside the week on the board; false after a weekend head start, when next week is up already. */
export function weekBegun(): boolean {
  return toISODate(new Date()) >= useStore.getState().data.week.start;
}

export function nextDay(key: DayKey): DayKey {
  const i = WEEK_ORDER.indexOf(key);
  return WEEK_ORDER[Math.min(i + 1, WEEK_ORDER.length - 1)];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day written YYYY-MM-DD; 2026-02-31 is not one, though Date.parse would roll it into March. */
export function isIsoDate(v: string): boolean {
  if (!ISO.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export const weeksLabel = (n: number) => (n === 1 ? '1 week' : `${n} weeks`);

/** How much room a day has left: "2h free", "full", or "over by 1h". */
export function roomLeft(free: number): string {
  if (free > 0) return `${formatMinutes(free)} free`;
  return free === 0 ? 'full' : `over by ${formatMinutes(-free)}`;
}
