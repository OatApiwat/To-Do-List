import type { Prisma, Task, TaskStatus } from '@prisma/client';
import { prisma } from '../db.js';
import { buildCalendar, toDateStr, todayUtc, workingDays, type WorkCalendar } from '../lib/dates.js';

type Tx = Prisma.TransactionClient;

export const taskInclude = {
  _count: { select: { attachments: true } },
  cancelledBy: { select: { username: true, displayName: true } },
  assignees: {
    include: {
      pic: {
        include: { departments: { include: { department: { select: { id: true, name: true } } } } },
      },
    },
  },
} satisfies Prisma.TaskInclude;

type TaskWithAssignees = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

export async function loadCalendar(project: { excludeWeekends: boolean }, db: Tx = prisma): Promise<WorkCalendar> {
  const holidays = await db.holiday.findMany({ select: { date: true, repeat: true, repeatUntil: true } });
  return buildCalendar(project.excludeWeekends, holidays);
}

/** Finished or cancelled: nothing more is expected from the task. */
export const isClosed = (status: TaskStatus) => status === 'DONE' || status === 'CANCELLED';

export function isDelayed(task: Pick<Task, 'status' | 'planEnd'>, today = todayUtc()): boolean {
  return !isClosed(task.status) && task.planEnd < today;
}

/** A parent's own sub-tasks (direct children only, not theirs) by status (delayed = open and past its plan end; doneLate = finished after it). */
export type SubTaskCounts = {
  total: number;
  done: number;
  doneLate: number;
  delayed: number;
  inProgress: number;
  notStarted: number;
  cancelled: number;
  /** Cancelled work further down, under sub-tasks that are not cancelled themselves. */
  cancelledDeeper: number;
};
const noCounts = (): SubTaskCounts => ({ total: 0, done: 0, doneLate: 0, delayed: 0, inProgress: 0, notStarted: 0, cancelled: 0, cancelledDeeper: 0 });

function statusCount(task: Task, delayed: boolean): SubTaskCounts {
  const c = noCounts();
  c.total = 1;
  if (task.status === 'CANCELLED') c.cancelled = 1;
  else if (task.status === 'DONE') {
    if (task.actualEnd && task.actualEnd > task.planEnd) c.doneLate = 1;
    else c.done = 1;
  } else if (delayed) c.delayed = 1;
  else if (task.status === 'IN_PROGRESS') c.inProgress = 1;
  else c.notStarted = 1;
  return c;
}

/**
 * Orders tasks depth-first by sort order and adds the computed fields the UI needs:
 * outline number (1, 1.1, ...), level, working days and delay flag.
 */
export function serializeTasks(tasks: TaskWithAssignees[], calendar: WorkCalendar) {
  const today = todayUtc();
  const byParent = new Map<number | null, TaskWithAssignees[]>();
  for (const task of tasks) {
    const list = byParent.get(task.parentId) ?? [];
    list.push(task);
    byParent.set(task.parentId, list);
  }
  for (const list of byParent.values()) list.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

  // What sits below each parent: open work past its plan end, and cancelled leaf work.
  const delayedBelow = new Set<number>();
  const cancelledLeavesBelow = new Map<number, number>();
  const scan = (task: TaskWithAssignees): { delayed: boolean; cancelled: number } => {
    const children = byParent.get(task.id);
    if (!children) return { delayed: task.status !== 'CANCELLED' && isDelayed(task, today), cancelled: task.status === 'CANCELLED' ? 1 : 0 };
    let delayed = false;
    let cancelled = 0;
    for (const child of children) {
      const below = scan(child);
      delayed ||= below.delayed;
      cancelled += below.cancelled;
    }
    if (delayed && task.status !== 'CANCELLED') delayedBelow.add(task.id);
    cancelledLeavesBelow.set(task.id, cancelled);
    return { delayed: delayed && task.status !== 'CANCELLED', cancelled };
  };
  (byParent.get(null) ?? []).forEach(scan);
  // Late: past its own plan end, or (a parent) with late work anywhere below it.
  const late = (task: TaskWithAssignees) => isDelayed(task, today) || delayedBelow.has(task.id);

  // Each parent's direct sub-tasks counted by their own status (a sub-task with sub-tasks of its
  // own counts once, by its rolled-up status): A with A1, A2 has 2 sub-tasks however deep they go (Oat).
  // A sub-task with late work inside counts as delayed; cancelled work deeper down is counted apart.
  const subTasks = new Map<number, SubTaskCounts>();
  for (const [parentId, children] of byParent) {
    if (parentId === null) continue;
    const sum = noCounts();
    for (const child of children) {
      const c = statusCount(child, late(child));
      for (const key of Object.keys(sum) as (keyof SubTaskCounts)[]) sum[key] += c[key];
      if (child.status !== 'CANCELLED') sum.cancelledDeeper += cancelledLeavesBelow.get(child.id) ?? 0;
    }
    subTasks.set(parentId, sum);
  }

  const result: ReturnType<typeof serializeTask>[] = [];
  const walk = (parentId: number | null, prefix: string, level: number) => {
    (byParent.get(parentId) ?? []).forEach((task, index) => {
      const wbs = prefix ? `${prefix}.${index + 1}` : String(index + 1);
      const hasChildren = byParent.has(task.id);
      result.push(serializeTask(task, { wbs, level, hasChildren, calendar, today, subTasks: subTasks.get(task.id) ?? null, cancelledBelow: (cancelledLeavesBelow.get(task.id) ?? 0) > 0, delayed: late(task) }));
      walk(task.id, wbs, level + 1);
    });
  };
  walk(null, '', 0);
  return result;
}

function serializeTask(
  task: TaskWithAssignees,
  ctx: { wbs: string; level: number; hasChildren: boolean; calendar: WorkCalendar; today: Date; subTasks: SubTaskCounts | null; cancelledBelow: boolean; delayed: boolean },
) {
  return {
    id: task.id,
    parentId: task.parentId,
    sortOrder: task.sortOrder,
    wbs: ctx.wbs,
    level: ctx.level,
    hasChildren: ctx.hasChildren,
    name: task.name,
    planStart: toDateStr(task.planStart),
    planEnd: toDateStr(task.planEnd),
    actualStart: toDateStr(task.actualStart),
    actualEnd: toDateStr(task.actualEnd),
    baselineStart: toDateStr(task.baselineStart),
    baselineEnd: toDateStr(task.baselineEnd),
    // Calendar days the plan end moved since the baseline (+ later, - earlier); null without a baseline.
    slipDays: task.baselineEnd ? Math.round((task.planEnd.getTime() - task.baselineEnd.getTime()) / 86_400_000) : null,
    progress: task.progress,
    status: task.status,
    // A parent is also late when work below it is (Oat: delays must not hide inside a topic).
    isDelayed: ctx.delayed,
    remark: task.remark,
    /** Files attached to the task (listed in the task form, 📎 in the Remark column). */
    attachmentCount: task._count.attachments,
    subTasks: ctx.subTasks,
    cancelledBelow: ctx.cancelledBelow,
    cancelledAt: task.cancelledAt,
    cancelReason: task.cancelReason,
    cancelledBy: task.cancelledBy ? (task.cancelledBy.displayName ?? task.cancelledBy.username) : null,
    workingDays: workingDays(task.planStart, task.planEnd, ctx.calendar),
    assignees: task.assignees.map(({ pic }) => ({
      id: pic.id,
      name: pic.name,
      userId: pic.userId,
      departments: pic.departments.map((d) => d.department),
    })),
  };
}

export type SerializedTask = ReturnType<typeof serializeTask>;

export async function listProjectTasks(projectId: number, calendar: WorkCalendar, db: Tx = prisma) {
  const tasks = await db.task.findMany({ where: { projectId }, include: taskInclude });
  return serializeTasks(tasks, calendar);
}

/** Leaf-task fields that follow from a new progress value (Plan vs Actual auto-update). */
export function progressFields(
  task: Pick<Task, 'actualStart' | 'actualEnd' | 'completedAt'> & Partial<Pick<Task, 'planStart' | 'planEnd'>>,
  progress: number,
): Pick<Task, 'progress' | 'status' | 'actualStart' | 'actualEnd' | 'completedAt'> {
  const today = todayUtc();
  if (progress <= 0) {
    return { progress: 0, status: 'NOT_STARTED', actualStart: null, actualEnd: null, completedAt: null };
  }
  // Progress reported without actual dates: work whose plan has already started is taken to have
  // started on plan, and work reported done after its plan end to have finished on it, rather than
  // today (which made every catch-up entry look late). The actual dates can be edited when it really was.
  const start = task.actualStart ?? (task.planStart && task.planStart <= today ? task.planStart : today);
  if (progress >= 100) {
    const planned = task.planEnd && task.planEnd < today ? task.planEnd : today;
    return {
      progress: 100,
      status: 'DONE',
      actualStart: start,
      actualEnd: task.actualEnd ?? (planned < start ? start : planned),
      completedAt: task.completedAt ?? new Date(),
    };
  }
  return { progress, status: 'IN_PROGRESS', actualStart: start, actualEnd: null, completedAt: null };
}

/**
 * Leaf work beneath a task, weighted by working days: `open` covers leaves that are not cancelled
 * (what counts towards progress), `all` covers every leaf (how far work got, for cancelled tasks).
 */
export type LeafTotals = { openSum: number; openWeight: number; allSum: number; allWeight: number };
export type TotalsOf = (task: Task) => LeafTotals;

function leafTotal(task: Task, calendar: WorkCalendar): LeafTotals {
  const weight = Math.max(1, workingDays(task.planStart, task.planEnd, calendar));
  const sum = task.progress * weight;
  return task.status === 'CANCELLED'
    ? { openSum: 0, openWeight: 0, allSum: sum, allWeight: weight }
    : { openSum: sum, openWeight: weight, allSum: sum, allWeight: weight };
}

/**
 * Totals of the leaf tasks beneath each task, so a parent's progress (and the project's) is the
 * same leaf-weighted average whichever level it is read from.
 */
export function leafTotals(tasks: Task[], calendar: WorkCalendar): TotalsOf {
  const children = new Map<number, Task[]>();
  for (const task of tasks) {
    if (task.parentId !== null) children.set(task.parentId, [...(children.get(task.parentId) ?? []), task]);
  }
  const totals = (task: Task): LeafTotals => {
    const kids = children.get(task.id);
    if (!kids?.length) return leafTotal(task, calendar);
    return kids.map(totals).reduce((acc, t) => ({
      openSum: acc.openSum + t.openSum,
      openWeight: acc.openWeight + t.openWeight,
      allSum: acc.allSum + t.allSum,
      allWeight: acc.allWeight + t.allWeight,
    }));
  };
  return totals;
}

/**
 * Values a parent task takes from its direct children. Cancelled work keeps its place on the plan
 * but is left out of progress and status: once the rest is finished the parent is done. A parent whose
 * children are all cancelled, or that was cancelled itself (`self.cancelledAt`), is cancelled.
 * `totalsOf` gives the leaf work beneath a child (default: the child itself as a leaf; see leafTotals).
 */
export function rollup(
  children: Task[],
  calendar: WorkCalendar,
  self: Pick<Task, 'completedAt' | 'cancelledAt'>,
  totalsOf: TotalsOf = (child) => leafTotal(child, calendar),
) {
  const min = (dates: Date[]) => new Date(Math.min(...dates.map((d) => d.getTime())));
  const max = (dates: Date[]) => new Date(Math.max(...dates.map((d) => d.getTime())));

  const active = children.filter((c) => c.status !== 'CANCELLED');
  const activeDone = active.length > 0 && active.every((c) => c.status === 'DONE');
  // Cancelled sub-tasks are left out of the parent's status (Oat): it is done once the rest is done.
  // The client shows such a parent in its own colour (DONE_PARTIAL) so it does not read as fully delivered.
  const cancelled = Boolean(self.cancelledAt) || active.length === 0;
  const allDone = !cancelled && activeDone;

  const totals = children.map(totalsOf);
  const sum = (key: keyof LeafTotals) => totals.reduce((acc, t) => acc + t[key], 0);
  // Open work: progress of what is still to be delivered. Cancelled: how far the work got.
  const progress =
    !cancelled && sum('openWeight') > 0 ? Math.round(sum('openSum') / sum('openWeight')) : Math.round(sum('allSum') / sum('allWeight'));

  const counted = cancelled ? children : active;
  const started = counted.some((c) => c.status !== 'NOT_STARTED');
  const actualStarts = counted.flatMap((c) => (c.actualStart ? [c.actualStart] : []));
  const actualEnds = counted.flatMap((c) => (c.actualEnd ? [c.actualEnd] : []));
  const status: TaskStatus = cancelled ? 'CANCELLED' : allDone ? 'DONE' : started ? 'IN_PROGRESS' : 'NOT_STARTED';
  // Work stopped: a closed parent ends with its last finished sub-task.
  const ended = allDone || (cancelled && activeDone);

  return {
    planStart: min(children.map((c) => c.planStart)),
    planEnd: max(children.map((c) => c.planEnd)),
    actualStart: actualStarts.length ? min(actualStarts) : null,
    actualEnd: ended && actualEnds.length ? max(actualEnds) : null,
    progress: allDone ? 100 : progress,
    status,
    completedAt: allDone ? (self.completedAt ?? new Date()) : null,
  };
}

/** Who changed the plan and why, recorded on parents whose dates move as a result (with a baseline). */
export type PlanAudit = { userId: number; reason: string | null };

/**
 * Walks from `taskId` up to the root, re-deriving every parent from its children. A task left with
 * no children becomes an ordinary task again (see asLeaf). With `audit`, a parent whose plan dates
 * move gets a plan-change row too, once the project has a baseline.
 */
export async function syncAncestors(tx: Tx, taskId: number | null, calendar: WorkCalendar, audit?: PlanAudit) {
  if (taskId === null) return;
  const start = await tx.task.findUnique({ where: { id: taskId }, select: { projectId: true } });
  if (!start) return;
  const [tasks, project] = await Promise.all([
    tx.task.findMany({ where: { projectId: start.projectId } }),
    tx.project.findUnique({ where: { id: start.projectId }, select: { baselineAt: true } }),
  ]);
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const totalsOf = leafTotals(tasks, calendar);
  for (let current = byId.get(taskId); current; current = current.parentId === null ? undefined : byId.get(current.parentId)) {
    const parentId: number = current.id;
    const children = tasks.filter((task) => task.parentId === parentId);
    const rolled = children.length ? rollup(children, calendar, current, totalsOf) : null;
    const data = rolled ?? asLeaf(current);
    if (!data) continue;
    const moved = rolled && (rolled.planStart.getTime() !== current.planStart.getTime() || rolled.planEnd.getTime() !== current.planEnd.getTime());
    const log =
      moved && audit && project?.baselineAt
        ? { planChanges: { create: { userId: audit.userId, oldStart: current.planStart, oldEnd: current.planEnd, newStart: rolled.planStart, newEnd: rolled.planEnd, reason: audit.reason } } }
        : {};
    // Keep the in-memory copy current so the next level up rolls up the new values.
    Object.assign(current, data);
    await tx.task.update({ where: { id: current.id }, data: { ...data, ...log } });
  }
}

/**
 * A former parent whose last sub-task was removed: keep its plan and progress, but a status that only
 * came from the children (cancelled with no reason of its own) goes back to what its progress says.
 */
function asLeaf(task: Task) {
  if (task.status !== 'CANCELLED' || task.cancelledAt) return null;
  return progressFields(task, task.progress);
}

/**
 * Re-derives every parent task of a project from its children. Needed when the working
 * calendar changes (weekends setting, holidays), because parent progress is weighted by
 * working days.
 */
export async function resyncProject(projectId: number) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { excludeWeekends: true } });
  if (!project) return;
  const calendar = await loadCalendar(project);
  const tasks = await prisma.task.findMany({ where: { projectId } });
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const children = new Map<number, Task[]>();
  for (const task of tasks) {
    if (task.parentId === null) continue;
    children.set(task.parentId, [...(children.get(task.parentId) ?? []), task]);
  }
  const depth = (task: Task): number => (task.parentId === null ? 0 : 1 + depth(byId.get(task.parentId)!));
  const parents = tasks.filter((task) => children.has(task.id)).sort((a, b) => depth(b) - depth(a));
  const totalsOf = leafTotals(tasks, calendar);
  const updates: Prisma.PrismaPromise<unknown>[] = [];
  for (const parent of parents) {
    // Children were already refreshed in memory because deeper parents come first.
    const data = rollup(children.get(parent.id)!.map((child) => byId.get(child.id)!), calendar, parent, totalsOf);
    const changed = (Object.keys(data) as (keyof typeof data)[]).some((key) => String(data[key]) !== String(parent[key]));
    if (!changed) continue;
    Object.assign(parent, data);
    updates.push(prisma.task.update({ where: { id: parent.id }, data }));
  }
  if (updates.length) await prisma.$transaction(updates);
}

/**
 * Work whose plan start has come without an actual start recorded is taken to have started on its
 * plan start (Oat): it gets that actual start and shows as in progress. An actual start someone
 * entered is never changed. Runs at start-up and whenever tasks or projects are read, so it keeps
 * up as the days pass; a run with nothing due costs one query.
 */
export async function startDueWork(projectIds?: number[]) {
  const due = await prisma.task.findMany({
    where: {
      ...(projectIds && { projectId: { in: projectIds } }),
      project: { status: { in: ['ACTIVE', 'ON_HOLD'] } },
      status: 'NOT_STARTED',
      actualStart: null,
      planStart: { lte: todayUtc() },
      children: { none: {} },
    },
    select: { id: true, projectId: true, planStart: true },
  });
  if (!due.length) return;
  await prisma.$transaction(due.map((task) => prisma.task.update({ where: { id: task.id }, data: { actualStart: task.planStart, status: 'IN_PROGRESS' } })));
  for (const projectId of new Set(due.map((task) => task.projectId))) await resyncProject(projectId);
}

export async function resyncAllProjects() {
  const projects = await prisma.project.findMany({ select: { id: true } });
  for (const { id } of projects) await resyncProject(id);
}
