import type { Task } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { buildCalendar, parseDateStr, workingDays, type WorkCalendar } from '../lib/dates.js';
import { leafTotals, progressFields, rollup } from '../services/taskService.js';

const d = parseDateStr;
const weekdays: WorkCalendar = { excludeWeekends: true, holidays: new Set() };

function task(overrides: Partial<Task>): Task {
  return {
    id: 1,
    projectId: 1,
    parentId: null,
    sortOrder: 1,
    name: 'task',
    planStart: d('2026-10-05'),
    planEnd: d('2026-10-09'),
    actualStart: null,
    actualEnd: null,
    progress: 0,
    status: 'NOT_STARTED',
    completedAt: null,
    baselineStart: null,
    baselineEnd: null,
    cancelledAt: null,
    cancelReason: null,
    cancelledById: null,
    remark: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('workingDays', () => {
  it('skips weekends and holidays', () => {
    // Mon 5 Oct 2026 .. Sun 11 Oct 2026, with Wednesday as a holiday
    const calendar = { excludeWeekends: true, holidays: new Set(['2026-10-07']) };
    expect(workingDays(d('2026-10-05'), d('2026-10-11'), calendar)).toBe(4);
  });

  it('counts every day when weekends are included', () => {
    expect(workingDays(d('2026-10-05'), d('2026-10-11'), { excludeWeekends: false, holidays: new Set() })).toBe(7);
  });
});

const open = { completedAt: null, cancelledAt: null };

describe('rollup', () => {
  it('spans the earliest start and latest end of the children', () => {
    const result = rollup(
      [task({ planStart: d('2026-10-05'), planEnd: d('2026-10-06') }), task({ planStart: d('2026-10-08'), planEnd: d('2026-10-20') })],
      weekdays,
      open,
    );
    expect(result.planStart).toEqual(d('2026-10-05'));
    expect(result.planEnd).toEqual(d('2026-10-20'));
  });

  it('weights progress by working days and is done only when all children are done', () => {
    const result = rollup(
      [
        task({ planStart: d('2026-10-05'), planEnd: d('2026-10-05'), progress: 100, status: 'DONE', actualStart: d('2026-10-05'), actualEnd: d('2026-10-05') }),
        task({ planStart: d('2026-10-06'), planEnd: d('2026-10-08'), progress: 0 }),
      ],
      weekdays,
      open,
    );
    expect(result.progress).toBe(25); // 1 day at 100% + 3 days at 0%
    expect(result.status).toBe('IN_PROGRESS');
    expect(result.actualStart).toEqual(d('2026-10-05'));
    expect(result.actualEnd).toBeNull();
  });

  it('completes the parent when every child is done', () => {
    const result = rollup(
      [
        task({ progress: 100, status: 'DONE', actualStart: d('2026-10-05'), actualEnd: d('2026-10-07') }),
        task({ progress: 100, status: 'DONE', actualStart: d('2026-10-06'), actualEnd: d('2026-10-12') }),
      ],
      weekdays,
      open,
    );
    expect(result).toMatchObject({ status: 'DONE', progress: 100, actualEnd: d('2026-10-12') });
  });

  it('leaves cancelled children out of progress while work is open', () => {
    const result = rollup(
      [
        task({ planStart: d('2026-10-05'), planEnd: d('2026-10-05'), progress: 100, status: 'DONE', actualStart: d('2026-10-05'), actualEnd: d('2026-10-05') }),
        task({ planStart: d('2026-10-06'), planEnd: d('2026-10-07'), progress: 0 }),
        task({ planStart: d('2026-10-06'), planEnd: d('2026-10-20'), progress: 30, status: 'CANCELLED' }),
      ],
      weekdays,
      open,
    );
    expect(result).toMatchObject({ status: 'IN_PROGRESS', progress: 33, planEnd: d('2026-10-20') }); // 1 day at 100% + 2 days at 0%
  });

  it('leaves cancelled sub-tasks out of the status: done once the rest is done', () => {
    const result = rollup(
      [
        task({ planStart: d('2026-10-05'), planEnd: d('2026-10-05'), progress: 100, status: 'DONE', actualStart: d('2026-10-05'), actualEnd: d('2026-10-05') }),
        task({ planStart: d('2026-10-06'), planEnd: d('2026-10-08'), progress: 0, status: 'CANCELLED' }),
      ],
      weekdays,
      open,
    );
    expect(result).toMatchObject({ status: 'DONE', progress: 100, actualEnd: d('2026-10-05') });
    expect(result.completedAt).not.toBeNull();
  });

  it('is cancelled when every child is cancelled or the parent itself was cancelled', () => {
    const children = [task({ progress: 40, status: 'CANCELLED' }), task({ progress: 0, status: 'CANCELLED' })];
    expect(rollup(children, weekdays, open)).toMatchObject({ status: 'CANCELLED', progress: 20, completedAt: null });
    const mixed = [task({ progress: 100, status: 'DONE' }), task({ progress: 0, status: 'CANCELLED' })];
    expect(rollup(mixed, weekdays, { completedAt: null, cancelledAt: new Date() })).toMatchObject({ status: 'CANCELLED', progress: 50 });
  });
});

describe('leafTotals', () => {
  it('rolls up leaf work, so every level gives the same overall %', () => {
    const root = task({ id: 1, planStart: d('2026-10-05'), planEnd: d('2026-10-23') });
    const a = task({ id: 2, parentId: 1, planStart: d('2026-10-05'), planEnd: d('2026-10-09'), progress: 100, status: 'DONE' }); // 5 days
    const b = task({ id: 3, parentId: 1, planStart: d('2026-10-19'), planEnd: d('2026-10-23') }); // 5 days, gap before it
    const c = task({ id: 4, parentId: 1, planStart: d('2026-10-12'), planEnd: d('2026-10-16'), status: 'CANCELLED' });
    const other = task({ id: 5, planStart: d('2026-10-05'), planEnd: d('2026-10-06'), progress: 50, status: 'IN_PROGRESS' }); // 2 days
    const totalsOf = leafTotals([root, a, b, c, other], weekdays);
    expect(totalsOf(root)).toMatchObject({ openWeight: 10, allWeight: 15 }); // the gap is not counted
    const parent = { ...root, ...rollup([a, b, c], weekdays, open, totalsOf) };
    expect(parent.progress).toBe(50);
    const top = rollup([parent, other], weekdays, open, leafTotals([root, a, b, c, other], weekdays));
    expect(top.progress).toBe(Math.round((5 * 100 + 5 * 0 + 2 * 50) / 12));
  });
});

describe('progressFields', () => {
  it('records the actual start on first progress and the end at 100%', () => {
    const started = progressFields(task({}), 30);
    expect(started.status).toBe('IN_PROGRESS');
    expect(started.actualStart).not.toBeNull();
    expect(started.actualEnd).toBeNull();

    const done = progressFields(task({ actualStart: d('2026-10-01') }), 100);
    expect(done).toMatchObject({ status: 'DONE', actualStart: d('2026-10-01') });
    expect(done.actualEnd).not.toBeNull();
  });

  it('takes work reported on a past plan as started and finished on plan, not today', () => {
    // Plan 05/10-09/10/2026 is in the past by the time this runs (the app's today is later).
    expect(progressFields(task({}), 40)).toMatchObject({ status: 'IN_PROGRESS', actualStart: d('2026-10-05') });
    expect(progressFields(task({}), 100)).toMatchObject({ status: 'DONE', actualStart: d('2026-10-05'), actualEnd: d('2026-10-09') });
    // Actual dates already entered are kept.
    expect(progressFields(task({ actualStart: d('2026-10-07') }), 100)).toMatchObject({ actualStart: d('2026-10-07'), actualEnd: d('2026-10-09') });
  });

  it('resets actuals when progress goes back to 0', () => {
    expect(progressFields(task({ actualStart: d('2026-10-01') }), 0)).toMatchObject({ status: 'NOT_STARTED', actualStart: null });
  });
});

describe('repeating holidays', () => {
  const row = (date: string, repeat: 'NONE' | 'WEEKLY' | 'YEARLY', until: string | null = null) => ({
    date: d(date),
    repeat,
    repeatUntil: until ? d(until) : null,
  });

  it('skips a yearly holiday in later years but not before it starts', () => {
    const calendar = buildCalendar(false, [row('2026-04-13', 'YEARLY')]);
    expect(workingDays(d('2027-04-12'), d('2027-04-14'), calendar)).toBe(2);
    expect(workingDays(d('2025-04-12'), d('2025-04-14'), calendar)).toBe(3);
  });

  it('skips a weekly holiday on the same weekday until its end date', () => {
    // 2026-10-04 is a Sunday; repeat until the end of October.
    const calendar = buildCalendar(false, [row('2026-10-04', 'WEEKLY', '2026-10-31')]);
    expect(workingDays(d('2026-10-05'), d('2026-10-18'), calendar)).toBe(12); // two Sundays skipped
    expect(workingDays(d('2026-11-01'), d('2026-11-07'), calendar)).toBe(7); // after repeatUntil
  });
});

describe('date validation', async () => {
  const { dateStr } = await import('../lib/schemas.js');
  it('accepts real dates and rejects impossible or out-of-range ones', () => {
    expect(dateStr.safeParse('2026-02-28').success).toBe(true);
    expect(dateStr.safeParse('2028-02-29').success).toBe(true);
    for (const bad of ['2026-02-31', '2026-13-01', '0001-01-01', '9999-12-31', '2026-1-1']) {
      expect(dateStr.safeParse(bad).success).toBe(false);
    }
  });
});
