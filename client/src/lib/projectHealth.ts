import type { Task } from '../api/projects';
import { toDayNum, todayStr } from './dates';

// Portfolio maths for the executive report: planned vs actual % (weighted by working days),
// an S-curve over time and a simple RAG health rating.

/** NONE: nothing to rate (no open work yet, or the project is on hold, done or archived). */
export type Rag = 'GREEN' | 'AMBER' | 'RED' | 'NONE';

const weight = (task: Task) => Math.max(1, task.workingDays);
// Cancelled work is not delivered, so it is left out of every percentage and count.
const leavesOf = (tasks: Task[]) => tasks.filter((task) => !task.hasChildren && task.status !== 'CANCELLED');

/** Share (0..1) of a start-end span that has elapsed by the end of `day`. */
function elapsed(start: string, end: string, day: number) {
  const s = toDayNum(start);
  const e = toDayNum(end);
  if (day < s) return 0;
  if (day >= e) return 1;
  return (day - s + 1) / (e - s + 1);
}

/** Planned % complete on `day`, assuming every task progresses evenly through its plan. */
export function plannedPct(tasks: Task[], day: number, baseline = false) {
  const leaves = leavesOf(tasks);
  const total = leaves.reduce((sum, task) => sum + weight(task), 0);
  if (!total) return 0;
  const done = leaves.reduce((sum, task) => {
    const start = baseline ? task.baselineStart ?? task.planStart : task.planStart;
    const end = baseline ? task.baselineEnd ?? task.planEnd : task.planEnd;
    return sum + weight(task) * elapsed(start, end, day);
  }, 0);
  return (done / total) * 100;
}

/**
 * Actual % complete on `day`. Progress history is not stored, so each task's progress is
 * spread evenly from its actual start to its actual finish (or to today at its current %).
 */
export function actualPct(tasks: Task[], day: number) {
  const leaves = leavesOf(tasks);
  const total = leaves.reduce((sum, task) => sum + weight(task), 0);
  if (!total) return 0;
  const today = toDayNum(todayStr());
  const done = leaves.reduce((sum, task) => {
    if (!task.actualStart) return sum;
    const end = task.actualEnd ?? (toDayNum(task.actualStart) > today ? task.actualStart : todayStr());
    // Use the stored progress so the curve ends exactly on the current "Actual %".
    return sum + weight(task) * elapsed(task.actualStart, end, day) * task.progress;
  }, 0);
  return done / total;
}

export const currentActualPct = (tasks: Task[]) => {
  const leaves = leavesOf(tasks);
  const total = leaves.reduce((sum, task) => sum + weight(task), 0);
  return total ? leaves.reduce((sum, task) => sum + weight(task) * task.progress, 0) / total : 0;
};

export type SCurve = { days: number[]; plan: number[]; baseline: number[] | null; actual: (number | null)[]; todayIndex: number };

/** Sample the S-curve at most ~26 points from the first start to the last finish. */
export function buildSCurve(tasks: Task[]): SCurve | null {
  const leaves = leavesOf(tasks);
  if (!leaves.length) return null;
  const today = toDayNum(todayStr());
  const hasBaseline = leaves.some((task) => task.baselineStart && task.baselineEnd);
  let min = Infinity;
  let max = -Infinity;
  for (const task of leaves) {
    for (const value of [task.planStart, task.baselineStart, task.actualStart]) if (value) min = Math.min(min, toDayNum(value));
    for (const value of [task.planEnd, task.baselineEnd, task.actualEnd]) if (value) max = Math.max(max, toDayNum(value));
  }
  const step = Math.max(7, Math.ceil((max - min) / 24));
  const days: number[] = [];
  for (let day = min; day < max; day += step) days.push(day);
  days.push(max);
  // Make sure the curve has a point on today so "actual to date" ends exactly there.
  if (today > min && today < max && !days.includes(today)) {
    days.push(today);
    days.sort((a, b) => a - b);
  }
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    days,
    plan: days.map((day) => round(plannedPct(tasks, day))),
    baseline: hasBaseline ? days.map((day) => round(plannedPct(tasks, day, true))) : null,
    actual: days.map((day) => (day <= today ? round(actualPct(tasks, day)) : null)),
    todayIndex: days.filter((day) => day <= today).length - 1,
  };
}

export type ProjectHealth = {
  plan: number;
  actual: number;
  /** actual - plan, in percentage points (negative = behind). */
  variance: number;
  delayed: number;
  maxSlip: number | null;
  planEnd: string | null;
  rag: Rag;
};

export function projectHealth(tasks: Task[], isActive = true): ProjectHealth {
  const today = toDayNum(todayStr());
  const leaves = leavesOf(tasks);
  const plan = Math.round(plannedPct(tasks, today));
  const actual = Math.round(currentActualPct(tasks));
  const variance = actual - plan;
  const delayed = leaves.filter((task) => task.isDelayed).length;
  const slips = tasks.map((task) => task.slipDays).filter((slip): slip is number => slip !== null);
  const maxSlip = slips.length ? Math.max(...slips) : null;
  const planEnd = tasks.map((task) => task.planEnd).sort().at(-1) ?? null;
  let rag: Rag = isActive && leaves.length ? 'GREEN' : 'NONE';
  if (rag === 'GREEN') {
    if (variance < -15 || delayed >= Math.max(3, Math.ceil(leaves.length * 0.15))) rag = 'RED';
    else if (variance < -5 || delayed > 0) rag = 'AMBER';
  }
  return { plan, actual, variance, delayed, maxSlip, planEnd, rag };
}

export const ragMeta: Record<Rag, { hex: string; lightHex: string }> = {
  GREEN: { hex: '10B981', lightHex: 'D1FAE5' },
  AMBER: { hex: 'F59E0B', lightHex: 'FEF3C7' },
  RED: { hex: 'F43F5E', lightHex: 'FFE4E6' },
  NONE: { hex: '94A3B8', lightHex: 'F1F5F9' },
};

export const formatVariance = (value: number) => `${value > 0 ? '+' : ''}${value}%`;
