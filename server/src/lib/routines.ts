import { isNonWorkingDay, type WorkCalendar } from './dates.js';

const DAY_MS = 86_400_000;

export type RoutineFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export type RoutineRule = {
  frequency: RoutineFrequency;
  interval: number;
  weekdays: number[];
  monthDay: number | null;
  workdaysOnly: boolean;
  startDate: Date;
  endDate: Date | null;
};

export type OccurrenceStatus = 'DONE' | 'DONE_LATE' | 'MISSED' | 'DUE_TODAY' | 'UPCOMING';

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);
const dayDiff = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY_MS);
/** Monday of the week containing `d`. */
const weekStart = (d: Date) => addDays(d, -((d.getUTCDay() + 6) % 7));

/** The working day on or before `d` (looks back up to two weeks; keeps `d` if none). */
function previousWorkingDay(d: Date, calendar: WorkCalendar): Date {
  for (let i = 0; i < 14; i++) {
    const day = addDays(d, -i);
    if (!isNonWorkingDay(day, calendar)) return day;
  }
  return d;
}

/** Due dates of a routine between `from` and `to` (inclusive), oldest first. */
export function occurrences(rule: RoutineRule, from: Date, to: Date, calendar: WorkCalendar): Date[] {
  const start = rule.startDate;
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const first = from > start ? from : start;
  if (last < first) return [];
  const interval = Math.max(1, rule.interval);
  const out = new Map<number, Date>();
  const keep = (d: Date) => {
    const due = rule.workdaysOnly && rule.frequency !== 'DAILY' ? previousWorkingDay(d, calendar) : d;
    // A round that would move to before the routine starts is skipped.
    if (due >= start && due >= first && due <= last) out.set(due.getTime(), due);
  };

  if (rule.frequency === 'DAILY') {
    for (let d = first; d <= last; d = addDays(d, 1)) {
      if (dayDiff(start, d) % interval !== 0) continue;
      if (rule.workdaysOnly && isNonWorkingDay(d, calendar)) continue;
      out.set(d.getTime(), d);
    }
  } else if (rule.frequency === 'WEEKLY') {
    const base = weekStart(start);
    // Look a little past `last`: a date after it may move back into range.
    for (let d = first; d <= addDays(last, 14); d = addDays(d, 1)) {
      if (d < start || (rule.endDate && d > rule.endDate)) continue;
      const week = Math.floor(dayDiff(base, weekStart(d)) / 7);
      if (week % interval === 0 && rule.weekdays.includes(d.getUTCDay())) keep(d);
    }
  } else {
    const y0 = start.getUTCFullYear();
    const m0 = start.getUTCMonth();
    for (let k = 0; ; k += interval) {
      const y = y0 + Math.floor((m0 + k) / 12);
      const m = (m0 + k) % 12;
      const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const day = !rule.monthDay ? lastDay : Math.min(rule.monthDay, lastDay);
      const d = new Date(Date.UTC(y, m, day));
      if (d > addDays(last, 14)) break;
      if (d < start || (rule.endDate && d > rule.endDate)) continue;
      keep(d);
    }
  }
  return [...out.values()].sort((a, b) => a.getTime() - b.getTime());
}

/** Next due dates from `from` on (for previews). */
export function nextOccurrences(rule: RoutineRule, from: Date, count: number, calendar: WorkCalendar): Date[] {
  // Two years covers even "every 12 months" twice.
  return occurrences(rule, from, addDays(from, 800), calendar).slice(0, count);
}

export function occurrenceStatus(due: Date, today: Date, completedOn: Date | null): OccurrenceStatus {
  if (completedOn) return completedOn > due ? 'DONE_LATE' : 'DONE';
  if (due < today) return 'MISSED';
  return due.getTime() === today.getTime() ? 'DUE_TODAY' : 'UPCOMING';
}
