import type { Task } from '../api/projects';
import { addMonths, startOfMonth, toDayNum, todayStr } from './dates';
import { displayStatus, type DisplayStatus } from './taskStatus';

/** A main topic shown as one milestone: a diamond on the day it is due (or was finished). */
export type MilestonePoint = { task: Task; day: number; status: DisplayStatus; baselineDay: number | null };

export function milestonePoints(roots: Task[]): MilestonePoint[] {
  return roots
    .map((task) => {
      const status = displayStatus(task);
      const done = task.status === 'DONE' && task.actualEnd;
      return {
        task,
        day: toDayNum(done ? task.actualEnd! : task.planEnd),
        status,
        // Only worth drawing when the plan moved away from the baseline.
        baselineDay: task.baselineEnd && task.baselineEnd !== task.planEnd ? toDayNum(task.baselineEnd) : null,
      };
    })
    .sort((a, b) => a.day - b.day);
}

/** Whole months around every plan, actual and baseline date of the tasks, plus today. */
export function monthRange(tasks: Task[]): { start: number; end: number } {
  const today = toDayNum(todayStr());
  let min = today;
  let max = today;
  for (const task of tasks) {
    for (const d of [task.planStart, task.actualStart, task.baselineStart]) if (d) min = Math.min(min, toDayNum(d));
    for (const d of [task.planEnd, task.actualEnd, task.baselineEnd]) if (d) max = Math.max(max, toDayNum(d));
  }
  return { start: startOfMonth(min), end: addMonths(startOfMonth(max), 1) - 1 };
}

/** First day of every month in the range. */
export function monthStarts(range: { start: number; end: number }): number[] {
  const months: number[] = [];
  for (let m = startOfMonth(range.start); m <= range.end; m = addMonths(m, 1)) months.push(m);
  return months;
}

/**
 * Stacks milestone labels so they never overlap: each label (width `labelW`, centred on its x)
 * takes the first free level, trying just above the axis, then just below, then further out.
 * Returns one level per x: -1, -2, … above the axis and 1, 2, … below it.
 */
export function stackLabels(xs: number[], labelW: number, totalW: number, maxLevels = 4): number[] {
  const order: number[] = [];
  for (let i = 1; i <= maxLevels; i++) order.push(-i, i);
  const lastEnd = new Map<number, number>(order.map((level) => [level, -Infinity]));
  return xs.map((x) => {
    const left = Math.min(Math.max(0, x - labelW / 2), Math.max(0, totalW - labelW));
    let level = order.find((l) => lastEnd.get(l)! + 6 <= left);
    // Too crowded: reuse the level whose last label ends first.
    if (level === undefined) level = order.reduce((best, l) => (lastEnd.get(l)! < lastEnd.get(best)! ? l : best), order[0]);
    lastEnd.set(level, left + labelW);
    return level;
  });
}
