import { t } from './i18n';
import type { Task } from '../api/projects';
import { todayStr } from './dates';

export type DisplayStatus = 'DONE' | 'DONE_LATE' | 'DONE_PARTIAL' | 'DELAYED' | 'IN_PROGRESS' | 'NOT_STARTED' | 'CANCELLED';

type StatusInput = Pick<Task, 'status' | 'isDelayed' | 'planEnd' | 'actualEnd'> & Partial<Pick<Task, 'cancelledBelow'>>;

/**
 * Colour/status of a task measured against its plan. Pass `planEnd` to evaluate a plan that is
 * being dragged (not saved yet), so the colour follows the bar while it moves.
 */
export function displayStatus(task: StatusInput, planEnd = task.planEnd): DisplayStatus {
  if (task.status === 'CANCELLED') return 'CANCELLED';
  // A parent finished with some sub-tasks cancelled: done, but in its own colour (not delivered in full).
  if (task.status === 'DONE' && task.cancelledBelow) return 'DONE_PARTIAL';
  if (task.status === 'DONE') return task.actualEnd && task.actualEnd > planEnd ? 'DONE_LATE' : 'DONE';
  if (planEnd !== task.planEnd ? planEnd < todayStr() : task.isDelayed) return 'DELAYED';
  return task.status;
}

/** Same rule as the server: an unfinished task is late once today is past its plan end. */
export function isDelayedFor(status: Task['status'], planEnd: string): boolean {
  return status !== 'DONE' && status !== 'CANCELLED' && planEnd < todayStr();
}

export const statusLabel = (status: DisplayStatus) => t(`status.${status}` as const);

// bar: solid fill; track: light tint of the same colour (Actual bar background); fill: progress gradient.
export const statusMeta: Record<
  DisplayStatus,
  { bar: string; track: string; fill: string; badge: 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'teal'; hex: string; lightHex: string }
> = {
  DONE: { bar: 'bg-emerald-500', track: 'bg-emerald-100', fill: 'bg-gradient-to-r from-emerald-400 to-emerald-600', badge: 'green', hex: '10B981', lightHex: 'D1FAE5' },
  DONE_LATE: { bar: 'bg-amber-500', track: 'bg-amber-100', fill: 'bg-gradient-to-r from-amber-400 to-orange-500', badge: 'amber', hex: 'F59E0B', lightHex: 'FEF3C7' },
  DONE_PARTIAL: { bar: 'bg-teal-500', track: 'bg-teal-100', fill: 'bg-gradient-to-r from-teal-400 to-cyan-600', badge: 'teal', hex: '0D9488', lightHex: 'CCFBF1' },
  DELAYED: { bar: 'bg-rose-500', track: 'bg-rose-100', fill: 'bg-gradient-to-r from-rose-400 to-rose-600', badge: 'red', hex: 'F43F5E', lightHex: 'FFE4E6' },
  IN_PROGRESS: { bar: 'bg-blue-500', track: 'bg-blue-100', fill: 'bg-gradient-to-r from-blue-400 to-indigo-500', badge: 'blue', hex: '3B82F6', lightHex: 'DBEAFE' },
  NOT_STARTED: { bar: 'bg-slate-400', track: 'bg-slate-200', fill: 'bg-gradient-to-r from-slate-300 to-slate-400', badge: 'slate', hex: '94A3B8', lightHex: 'E2E8F0' },
  CANCELLED: { bar: 'bg-stone-500', track: 'bg-stone-200', fill: 'bg-hatch-cancel', badge: 'slate', hex: '78716C', lightHex: 'E7E5E4' },
};

/** Not delivered: kept on the plan, left out of progress, lateness and counts. */
export const isCancelled = (task: Pick<Task, 'status'>) => task.status === 'CANCELLED';

/** Why a cancelled task was stopped; a parent cancelled only because all its sub-tasks were has no reason of its own. */
export const cancelReasonText = (task: Pick<Task, 'cancelReason' | 'hasChildren'>) =>
  task.cancelReason ?? (task.hasChildren ? t('cancel.allChildren') : '-');
/** Short form of the reason for the line under a task name in the Gantt (the full text is in the tooltip and Remark). */
export const cancelReasonShort = (task: Pick<Task, 'cancelReason' | 'hasChildren'>) =>
  task.cancelReason ?? (task.hasChildren ? t('cancel.childrenShort') : '-');

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

export type SubTaskCounts = NonNullable<Task['subTasks']>;
/** Order and colours of the sub-task status counts (column chips and remarks). */
export const SUB_COUNT_KEYS = ['done', 'doneLate', 'delayed', 'inProgress', 'notStarted', 'cancelled', 'cancelledDeeper'] as const;
export type SubCountKey = (typeof SUB_COUNT_KEYS)[number];
export const subCountStatus: Record<SubCountKey, DisplayStatus> = {
  done: 'DONE',
  doneLate: 'DONE_LATE',
  delayed: 'DELAYED',
  inProgress: 'IN_PROGRESS',
  notStarted: 'NOT_STARTED',
  cancelled: 'CANCELLED',
  cancelledDeeper: 'CANCELLED',
};
export const subCountText = (key: SubCountKey, n: number) => t(`auto.${key}`, { n });

/**
 * Automatic remark. A task: Completed / Completed, N days late / Delayed N days / In progress / Not started.
 * A parent: how many of its own sub-tasks are done, done late, delayed (late work inside counts), in progress,
 * not started and cancelled, plus cancelled work further down (no total: Oat).
 */
export function autoRemarks(task: Pick<Task, 'subTasks' | 'hasChildren' | 'status' | 'planEnd' | 'actualEnd' | 'isDelayed'>): string[] {
  const c = task.subTasks;
  if (task.hasChildren && c) {
    const parts = SUB_COUNT_KEYS.filter((key) => c[key] > 0).map((key) => subCountText(key, c[key]));
    return parts.length ? [parts.join(', ')] : [];
  }
  if (task.status === 'DONE') {
    const late = task.actualEnd ? daysBetween(task.planEnd, task.actualEnd) : 0;
    return [late > 0 ? t('auto.completedLate', { n: late }) : t('auto.completed')];
  }
  if (task.isDelayed) return [t('auto.delayedDays', { n: daysBetween(task.planEnd, todayStr()) })];
  if (task.status === 'IN_PROGRESS') return [t('auto.leafInProgress')];
  if (task.status === 'NOT_STARTED') return [t('auto.leafNotStarted')];
  return [];
}

/**
 * Shown struck through as cancelled: a cancelled task, or a parent that was cancelled itself.
 * A parent that is only closed because some sub-tasks were cancelled is not struck through (Oat):
 * the cancelled sub-tasks are, and the parent's remark counts them.
 */
export const isStruck = (task: Pick<Task, 'status' | 'hasChildren' | 'cancelledAt'>) =>
  task.status === 'CANCELLED' && (!task.hasChildren || Boolean(task.cancelledAt));
