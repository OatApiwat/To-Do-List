import type { RoutineRule } from '../api/routines';
import { locale, t } from './i18n';

/** Short weekday names in the UI language, Sunday first. */
export function weekdayNames(style: 'short' | 'long' = 'short'): string[] {
  const fmt = new Intl.DateTimeFormat(locale(), { weekday: style, timeZone: 'UTC' });
  // 2026-10-11 is a Sunday.
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2026, 9, 11 + i))));
}

/** Weekdays in display order, Monday first. */
export const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];

/** "Every Fri" / "Every 2 weeks on Mon, Thu" / "Monthly on the last day" / "Every quarter on day 15". */
export function scheduleText(rule: Pick<RoutineRule, 'frequency' | 'interval' | 'weekdays' | 'monthDay' | 'workdaysOnly'>): string {
  const n = rule.interval;
  if (rule.frequency === 'DAILY') return n === 1 ? t(rule.workdaysOnly ? 'routine.text.workdays' : 'routine.text.daily') : t('routine.text.everyNDays', { n });
  if (rule.frequency === 'WEEKLY') {
    const names = weekdayNames();
    const days = weekdayOrder.filter((d) => rule.weekdays.includes(d)).map((d) => names[d]).join(', ');
    return n === 1 ? t('routine.text.weekly', { days }) : t('routine.text.everyNWeeks', { n, days });
  }
  const day = rule.monthDay ? t('routine.text.day', { day: rule.monthDay }) : t('routine.text.lastDay');
  if (n === 3) return t('routine.text.quarterly', { day });
  return n === 1 ? t('routine.text.monthly', { day }) : t('routine.text.everyNMonths', { n, day });
}
