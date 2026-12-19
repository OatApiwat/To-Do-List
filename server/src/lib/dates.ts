// Task dates are calendar dates (Postgres `date`), handled as UTC midnight to avoid timezone drift.

const DAY_MS = 86_400_000;

export function toDateStr(date: Date): string;
export function toDateStr(date: Date | null): string | null;
export function toDateStr(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

export function parseDateStr(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** Time zone that decides what "today" is (delays, daily tasks, actual dates). */
export const APP_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Bangkok';

/** Today's date in the app time zone, as UTC midnight (the server itself may run in UTC). */
export function todayUtc(): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parseDateStr(ymd);
}

/** Calendar date (UTC midnight) of a moment in the app time zone, e.g. when something was completed. */
export function appDateOf(moment: Date): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment);
  return parseDateStr(ymd);
}

export type RepeatRule = { from: string; until: string | null };
export type WorkCalendar = {
  excludeWeekends: boolean;
  holidays: Set<string>; // one-off holidays, YYYY-MM-DD
  weekly?: Map<number, RepeatRule[]>; // weekday (0 = Sunday) -> rules
  yearly?: Map<string, RepeatRule[]>; // MM-DD -> rules
};

type HolidayRow = { date: Date; repeat: 'NONE' | 'WEEKLY' | 'YEARLY'; repeatUntil: Date | null };

/** Builds the working calendar from holiday rows, expanding weekly/yearly repeats lazily. */
export function buildCalendar(excludeWeekends: boolean, rows: HolidayRow[]): WorkCalendar {
  const calendar: WorkCalendar = { excludeWeekends, holidays: new Set(), weekly: new Map(), yearly: new Map() };
  for (const row of rows) {
    const from = toDateStr(row.date);
    const rule = { from, until: toDateStr(row.repeatUntil) };
    if (row.repeat === 'WEEKLY') {
      const day = row.date.getUTCDay();
      calendar.weekly!.set(day, [...(calendar.weekly!.get(day) ?? []), rule]);
    } else if (row.repeat === 'YEARLY') {
      const md = from.slice(5);
      calendar.yearly!.set(md, [...(calendar.yearly!.get(md) ?? []), rule]);
    } else {
      calendar.holidays.add(from);
    }
  }
  return calendar;
}

const inRule = (date: string, rules: RepeatRule[] | undefined) =>
  !!rules?.some((r) => date >= r.from && (r.until === null || date <= r.until));

export function isHoliday(day: Date, calendar: WorkCalendar): boolean {
  const date = toDateStr(day);
  return calendar.holidays.has(date) || inRule(date, calendar.weekly?.get(day.getUTCDay())) || inRule(date, calendar.yearly?.get(date.slice(5)));
}

/** Inclusive count of working days between two dates. */
export function workingDays(start: Date, end: Date, calendar: WorkCalendar): number {
  let count = 0;
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const day = new Date(t);
    const weekday = day.getUTCDay();
    if (calendar.excludeWeekends && (weekday === 0 || weekday === 6)) continue;
    if (isHoliday(day, calendar)) continue;
    count++;
  }
  return count;
}

/** Weekend (when excluded) or holiday. */
export function isNonWorkingDay(day: Date, calendar: WorkCalendar): boolean {
  const weekday = day.getUTCDay();
  return (calendar.excludeWeekends && (weekday === 0 || weekday === 6)) || isHoliday(day, calendar);
}
