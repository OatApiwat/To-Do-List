import type { Task } from '../../api/projects';
import type { Zoom } from '../../stores/ganttStore';
import { locale } from '../../lib/i18n';
import { addMonths, dayDate, startOfMonth, startOfWeek, toDayNum, todayStr } from '../../lib/dates';

export const PX_PER_DAY: Record<Zoom, number> = { day: 32, week: 14, month: 4 };

export type Segment = { start: number; days: number; label: string; muted?: boolean };

const monthFmt = () => new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
const monthOnlyFmt = () => new Intl.DateTimeFormat(locale(), { month: 'short', timeZone: 'UTC' });
const yearFmt = () => new Intl.DateTimeFormat(locale(), { year: 'numeric', timeZone: 'UTC' });

/** First and last day (inclusive) shown on the timeline, padded around all tasks and today. */
export function timelineRange(tasks: Task[], zoom: Zoom): { start: number; end: number } {
  const today = toDayNum(todayStr());
  let min = today;
  let max = today;
  for (const t of tasks) {
    min = Math.min(min, toDayNum(t.planStart), t.actualStart ? toDayNum(t.actualStart) : Infinity, t.baselineStart ? toDayNum(t.baselineStart) : Infinity);
    max = Math.max(max, toDayNum(t.planEnd), t.actualEnd ? toDayNum(t.actualEnd) : -Infinity, t.baselineEnd ? toDayNum(t.baselineEnd) : -Infinity);
  }
  if (zoom === 'day') return { start: startOfWeek(min - 3), end: startOfWeek(max + 14) + 6 };
  if (zoom === 'week') return { start: startOfWeek(min - 7), end: startOfWeek(max + 28) + 6 };
  return { start: addMonths(startOfMonth(min), -1), end: addMonths(startOfMonth(max), 3) - 1 };
}

function monthSegments(start: number, end: number, format: Intl.DateTimeFormat): Segment[] {
  const segments: Segment[] = [];
  for (let m = startOfMonth(start); m <= end; m = addMonths(m, 1)) {
    const s = Math.max(m, start);
    const e = Math.min(addMonths(m, 1) - 1, end);
    segments.push({ start: s, days: e - s + 1, label: format.format(dayDate(m)) });
  }
  return segments;
}

export function headerSegments(start: number, end: number, zoom: Zoom): { top: Segment[]; bottom: Segment[] } {
  if (zoom === 'day') {
    const bottom: Segment[] = [];
    for (let d = start; d <= end; d++) {
      const weekday = dayDate(d).getUTCDay();
      bottom.push({ start: d, days: 1, label: String(dayDate(d).getUTCDate()), muted: weekday === 0 || weekday === 6 });
    }
    return { top: monthSegments(start, end, monthFmt()), bottom };
  }
  if (zoom === 'week') {
    const bottom: Segment[] = [];
    for (let d = start; d <= end; d += 7) {
      const date = dayDate(d);
      bottom.push({ start: d, days: Math.min(7, end - d + 1), label: `${date.getUTCDate()}/${date.getUTCMonth() + 1}` });
    }
    return { top: monthSegments(start, end, monthFmt()), bottom };
  }
  const bottom = monthSegments(start, end, monthOnlyFmt());
  const years = yearFmt();
  const top: Segment[] = [];
  for (const seg of bottom) {
    const label = years.format(dayDate(seg.start));
    const last = top[top.length - 1];
    if (last && last.label === label) last.days += seg.days;
    else top.push({ start: seg.start, days: seg.days, label });
  }
  return { top, bottom };
}
