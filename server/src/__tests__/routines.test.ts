import { describe, expect, it } from 'vitest';
import { buildCalendar, parseDateStr, toDateStr } from '../lib/dates.js';
import { occurrences, occurrenceStatus, type RoutineRule } from '../lib/routines.js';

const d = parseDateStr;
const cal = buildCalendar(true, [{ date: d('2026-10-13'), repeat: 'NONE', repeatUntil: null }]); // Tue 13 Oct holiday
const base: RoutineRule = { frequency: 'DAILY', interval: 1, weekdays: [], monthDay: null, workdaysOnly: true, startDate: d('2026-10-01'), endDate: null };
const run = (rule: Partial<RoutineRule>, from: string, to: string) => occurrences({ ...base, ...rule }, d(from), d(to), cal).map(toDateStr);

describe('routine occurrences', () => {
  it('daily skips weekends and holidays', () => {
    expect(run({}, '2026-10-09', '2026-10-14')).toEqual(['2026-10-09', '2026-10-12', '2026-10-14']);
  });
  it('daily every day when not workdays only', () => {
    expect(run({ workdaysOnly: false }, '2026-10-10', '2026-10-11')).toEqual(['2026-10-10', '2026-10-11']);
  });
  it('weekly on Friday, every 2 weeks from the start week', () => {
    expect(run({ frequency: 'WEEKLY', weekdays: [5], interval: 2 }, '2026-10-01', '2026-10-31')).toEqual(['2026-10-02', '2026-10-16', '2026-10-30']);
  });
  it('weekly date on a holiday moves to the previous working day', () => {
    expect(run({ frequency: 'WEEKLY', weekdays: [2] }, '2026-10-12', '2026-10-18')).toEqual(['2026-10-12']);
  });
  it('monthly last day, moved off the weekend', () => {
    // 31 Oct 2026 is a Saturday -> Friday 30 Oct; 30 Nov is a Monday.
    expect(run({ frequency: 'MONTHLY', monthDay: 0 }, '2026-10-01', '2026-11-30')).toEqual(['2026-10-30', '2026-11-30']);
  });
  it('monthly day 31 clamps to short months; quarterly steps 3 months', () => {
    expect(run({ frequency: 'MONTHLY', monthDay: 31, workdaysOnly: false }, '2027-02-01', '2027-02-28')).toEqual(['2027-02-28']);
    expect(run({ frequency: 'MONTHLY', monthDay: 15, interval: 3, workdaysOnly: false }, '2026-10-01', '2027-07-31')).toEqual(['2026-10-15', '2027-01-15', '2027-04-15', '2027-07-15']);
  });
  it('respects the end date', () => {
    expect(run({ endDate: d('2026-10-12') }, '2026-10-09', '2026-10-20')).toEqual(['2026-10-09', '2026-10-12']);
  });
  it('status', () => {
    expect(occurrenceStatus(d('2026-10-09'), d('2026-10-12'), d('2026-10-09'))).toBe('DONE');
    expect(occurrenceStatus(d('2026-10-09'), d('2026-10-12'), d('2026-10-10'))).toBe('DONE_LATE');
    expect(occurrenceStatus(d('2026-10-09'), d('2026-10-12'), null)).toBe('MISSED');
    expect(occurrenceStatus(d('2026-10-12'), d('2026-10-12'), null)).toBe('DUE_TODAY');
  });
});

describe('routine shifting at the start', () => {
  it('skips a round that would move to before the start date', () => {
    // Sunday 11 Oct moves to Friday 9 Oct, before the start -> skipped; Sunday 18 -> Friday 16.
    expect(run({ frequency: 'WEEKLY', weekdays: [0], startDate: d('2026-10-11') }, '2026-10-01', '2026-10-20')).toEqual(['2026-10-16']);
  });
});
