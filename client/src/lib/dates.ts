// Dates travel as YYYY-MM-DD strings. The Gantt works in whole "day numbers" (days since epoch, UTC).

const DAY_MS = 86_400_000;

export function toDayNum(value: string): number {
  return Math.round(Date.parse(`${value}T00:00:00Z`) / DAY_MS);
}

export function fromDayNum(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Must match the server's APP_TIMEZONE so "today" (delays, the Today line) is the same day on both sides. */
export const APP_TIMEZONE: string = import.meta.env.VITE_APP_TIMEZONE || 'Asia/Bangkok';

/** The calendar day (YYYY-MM-DD) of a moment in the app's time zone. */
export function appDateOf(moment: Date | string): string {
  const when = new Date(moment);
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(when);
  } catch {
    // unknown time zone name: fall back to the browser's own date
    return fromDayNum(Math.round(Date.UTC(when.getFullYear(), when.getMonth(), when.getDate()) / DAY_MS));
  }
}

export function todayStr(): string {
  return appDateOf(new Date());
}

export function dayDate(day: number): Date {
  return new Date(day * DAY_MS);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(day: number): number {
  return dayDate(day).getUTCDay();
}

export function startOfWeek(day: number): number {
  return day - ((weekday(day) + 6) % 7); // weeks start on Monday
}

export function startOfMonth(day: number): number {
  const d = dayDate(day);
  return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS);
}

export function addMonths(day: number, months: number): number {
  const d = dayDate(day);
  return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1) / DAY_MS);
}
