import type { Holiday } from '../api/types';
import { dayDate, fromDayNum, toDayNum } from './dates';

/**
 * Holidays falling between two day numbers (inclusive), keyed by day number with the holiday's
 * name. Same rules as the server calendar: one-off dates, weekly (same weekday) and yearly
 * (same day and month) repeats, each from its own date up to its optional end date.
 */
export function holidaysInRange(holidays: Holiday[], start: number, end: number): Map<number, string> {
  const result = new Map<number, string>();
  const add = (day: number, name: string | null) => {
    if (day < start || day > end) return;
    const current = result.get(day);
    result.set(day, current && name ? `${current}, ${name}` : current || name || '');
  };
  for (const h of holidays) {
    const from = toDayNum(h.date);
    const until = Math.min(end, h.repeatUntil ? toDayNum(h.repeatUntil) : end);
    if (h.repeat === 'WEEKLY') {
      // First matching weekday on or after the range start.
      let day = Math.max(from, start);
      day += (dayDate(from).getUTCDay() - dayDate(day).getUTCDay() + 7) % 7;
      for (; day <= until; day += 7) add(day, h.name);
    } else if (h.repeat === 'YEARLY') {
      const md = h.date.slice(5);
      const firstYear = Math.max(Number(h.date.slice(0, 4)), Number(fromDayNum(start).slice(0, 4)));
      for (let year = firstYear; year <= Number(fromDayNum(until).slice(0, 4)); year++) {
        const date = `${year}-${md}`;
        const day = toDayNum(date);
        // 29 Feb only exists in leap years.
        if (Number.isNaN(day) || fromDayNum(day) !== date) continue;
        if (day >= from && day <= until) add(day, h.name);
      }
    } else {
      add(from, h.name);
    }
  }
  return result;
}
