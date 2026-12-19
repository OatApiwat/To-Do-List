import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import type { AuthUser } from '../middleware/auth.js';
import { parseDateStr, toDateStr, todayUtc, workingDays } from '../lib/dates.js';
import { dateStr, idParam } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { blockReadOnly, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';
import { assertProjectOpen, getProjectForUser, requireManage } from '../services/access.js';
import { addTaskBaseline, deleteTaskBaseline } from '../services/baselineService.js';
import { sweepOrphanFiles } from './attachments.js';
import { listProjectTasks, loadCalendar, progressFields, startDueWork, syncAncestors } from '../services/taskService.js';

export const tasksRouter = Router();
tasksRouter.use(requireAuth(), blockReadOnly);

const createSchema = z
  .object({
    parentId: z.number().int().positive().nullable().optional(),
    name: z.string().trim().min(1, 'taskNameRequired').max(300),
    planStart: dateStr,
    planEnd: dateStr,
    assigneeIds: z.array(z.number().int().positive()).optional(),
    progress: z.number().int().min(0).max(100).optional(),
    remark: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((t) => t.planEnd >= t.planStart, { message: 'endBeforeStart' });

const updateSchema = z.object({
  name: z.string().trim().min(1, 'taskNameRequired').max(300).optional(),
  planStart: dateStr.optional(),
  planEnd: dateStr.optional(),
  actualStart: dateStr.nullable().optional(),
  actualEnd: dateStr.nullable().optional(),
  progress: z.number().int().min(0).max(100).optional(),
  assigneeIds: z.array(z.number().int().positive()).optional(),
  remark: z.string().trim().max(1000).nullable().optional(),
  /** Why the plan dates changed; required once the project has a baseline. */
  reason: z.string().trim().max(500).optional(),
});

/** People picked for a task: no duplicates, and new picks must be active PICs (`kept` may stay as they are). */
async function checkAssignees(ids: number[] | undefined, kept: number[] = []) {
  if (!ids) return undefined;
  const unique = [...new Set(ids)];
  const added = unique.filter((id) => !kept.includes(id));
  if (added.length) {
    const active = await prisma.pic.count({ where: { id: { in: added }, isActive: true } });
    if (active !== added.length) throw new HttpError(400, 'invalidAssignee');
  }
  return unique;
}

/** The nearest ancestor that was cancelled as a whole, if any (its sub-tasks cannot be reopened). */
async function cancelledAncestor(parentId: number | null) {
  for (let id = parentId; id !== null; ) {
    const parent = await prisma.task.findUniqueOrThrow({ where: { id }, select: { id: true, parentId: true, cancelledAt: true } });
    if (parent.cancelledAt) return parent;
    id = parent.parentId;
  }
  return null;
}

/** Actual dates record what happened, so they cannot be later than today. */
function assertNotFuture(...dates: (Date | null | undefined)[]) {
  const today = todayUtc();
  if (dates.some((d) => d && d > today)) throw new HttpError(400, 'actualInFuture');
}

/** Restoring keeps the actual start already recorded, even at 0%. */
function restoredFields(row: Parameters<typeof progressFields>[0] & { progress: number }) {
  const fields = progressFields(row, row.progress);
  return row.progress === 0 && row.actualStart ? { ...fields, status: 'IN_PROGRESS' as const, actualStart: row.actualStart } : fields;
}

async function respondWithTasks(res: import('express').Response, project: { id: number; excludeWeekends: boolean }) {
  await startDueWork([project.id]);
  res.json(await listProjectTasks(project.id, await loadCalendar(project)));
}

async function loadTask(id: number) {
  const task = await prisma.task.findUnique({
    where: { id },
    include: { children: { select: { id: true } }, assignees: { include: { pic: true } } },
  });
  if (!task) throw new HttpError(404, 'taskNotFound');
  return task;
}

function isAssignee(user: AuthUser, task: Awaited<ReturnType<typeof loadTask>>) {
  return task.assignees.some((a) => a.pic.userId === user.id);
}

// POST /api/projects/:id/tasks is mounted here too, see app.ts.
export const projectTasksRouter = Router({ mergeParams: true });
projectTasksRouter.use(requireAuth(), blockReadOnly);

projectTasksRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const projectId = parse(idParam, req.params.id);
    const { project } = await requireManage(req.user!, projectId);
    assertProjectOpen(project);
    const body = parse(createSchema, req.body);
    const assigneeIds = await checkAssignees(body.assigneeIds);
    const parentId = body.parentId ?? null;
    const planStart = parseDateStr(body.planStart);
    const planEnd = parseDateStr(body.planEnd);
    const calendar = await loadCalendar(project);
    if (workingDays(planStart, planEnd, calendar) === 0) throw new HttpError(400, 'noWorkingDays');
    let progress: Partial<ReturnType<typeof progressFields>> = {};
    if (body.progress) {
      // Work entered as already started or done: assume it went to plan, but never later than today.
      const today = todayUtc();
      const fields = progressFields({ actualStart: null, actualEnd: null, completedAt: null }, body.progress);
      const actualStart = planStart < today ? planStart : today;
      progress = {
        ...fields,
        actualStart,
        actualEnd: fields.actualEnd ? new Date(Math.max(actualStart.getTime(), Math.min(planEnd.getTime(), today.getTime()))) : null,
      };
    }
    if (parentId) {
      const parent = await prisma.task.findUnique({ where: { id: parentId }, include: { _count: { select: { children: true } } } });
      if (!parent || parent.projectId !== projectId) throw new HttpError(400, 'parentNotFound');
      // Cancelled as a whole (with a reason): restore it first. A parent that is only cancelled because
      // all its sub-tasks are can take new work, which reopens it.
      if (parent.cancelledAt || (await cancelledAncestor(parent.parentId))) throw new HttpError(400, 'parentCancelled');
      if (parent.status === 'CANCELLED' && parent._count.children === 0) throw new HttpError(400, 'parentCancelled');
      // A task getting its first sub-task becomes a roll-up of its children. Hand the progress already
      // reported on it (or just its actual start) to that first child so the parent keeps showing the same.
      if (parent._count.children === 0 && (parent.progress > 0 || parent.actualStart) && !body.progress) {
        const { status, actualStart, actualEnd, completedAt } = parent;
        progress = { progress: parent.progress, status, actualStart, actualEnd, completedAt };
      }
    }
    await prisma.$transaction(async (tx) => {
      const last = await tx.task.aggregate({ where: { projectId, parentId }, _max: { sortOrder: true } });
      await tx.task.create({
        data: {
          projectId,
          parentId,
          name: body.name,
          sortOrder: (last._max.sortOrder ?? 0) + 1,
          planStart,
          planEnd,
          remark: body.remark || null,
          ...progress,
          assignees: { create: (assigneeIds ?? []).map((picId) => ({ picId })) },
        },
      });
      await syncAncestors(tx, parentId, calendar, { userId: req.user!.id, reason: `Sub-task added: ${body.name}` });
    });
    res.status(201);
    await respondWithTasks(res, project);
  }),
);

tasksRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project, canManage } = await getProjectForUser(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    const body = parse(updateSchema, req.body);
    const isParent = task.children.length > 0;

    if (!canManage) {
      // Assignees may only report progress (and a remark) on their own tasks.
      const onlyProgress = Object.keys(body).every((k) => k === 'progress' || k === 'remark');
      if (!isAssignee(req.user!, task) || !onlyProgress || isParent) {
        throw new HttpError(403, 'progressOnlyOwnTasks');
      }
    }

    // A cancelled task keeps the progress it had when it was stopped; restore it first to report more.
    const changesProgress =
      (body.progress !== undefined && body.progress !== task.progress) || body.actualStart !== undefined || body.actualEnd !== undefined;
    if (task.status === 'CANCELLED' && changesProgress) throw new HttpError(400, 'taskCancelled');
    // Work under a parent that was cancelled as a whole stays as it was until the parent is restored.
    if (changesProgress && (await cancelledAncestor(task.parentId))) throw new HttpError(400, 'parentCancelled');
    const assigneeIds = await checkAssignees(body.assigneeIds, task.assignees.map((a) => a.picId));

    const data: Prisma.TaskUpdateInput = {};
    if (body.name !== undefined) data.name = body.name;
    if (body.remark !== undefined) data.remark = body.remark || null;
    if (assigneeIds) {
      data.assignees = { deleteMany: {}, create: assigneeIds.map((picId) => ({ picId })) };
    }
    // Dates, progress and actuals of a parent are derived from its sub-tasks: say so instead of ignoring them.
    if (isParent) {
      const differs =
        (body.planStart !== undefined && body.planStart !== toDateStr(task.planStart)) ||
        (body.planEnd !== undefined && body.planEnd !== toDateStr(task.planEnd)) ||
        (body.progress !== undefined && body.progress !== task.progress) ||
        (body.actualStart !== undefined && body.actualStart !== toDateStr(task.actualStart)) ||
        (body.actualEnd !== undefined && body.actualEnd !== toDateStr(task.actualEnd));
      if (differs) throw new HttpError(400, 'parentValuesDerived');
    }
    if (!isParent) {
      const planStart = body.planStart ? parseDateStr(body.planStart) : task.planStart;
      const planEnd = body.planEnd ? parseDateStr(body.planEnd) : task.planEnd;
      if (planEnd < planStart) throw new HttpError(400, 'endBeforeStart');
      const planMoved = planStart.getTime() !== task.planStart.getTime() || planEnd.getTime() !== task.planEnd.getTime();
      if (planMoved && workingDays(planStart, planEnd, await loadCalendar(project)) === 0) throw new HttpError(400, 'noWorkingDays');
      data.planStart = planStart;
      data.planEnd = planEnd;
      if (planStart.getTime() !== task.planStart.getTime() || planEnd.getTime() !== task.planEnd.getTime()) {
        if (project.baselineAt && !body.reason) throw new HttpError(400, 'planChangeReasonRequired');
        data.planChanges = {
          create: {
            userId: req.user!.id,
            oldStart: task.planStart,
            oldEnd: task.planEnd,
            newStart: planStart,
            newEnd: planEnd,
            reason: body.reason || null,
          },
        };
      }
      if (body.progress !== undefined && body.progress !== task.progress) {
        Object.assign(data, progressFields(task, body.progress));
      }
      if (body.actualStart !== undefined) data.actualStart = body.actualStart ? parseDateStr(body.actualStart) : null;
      if (body.actualEnd !== undefined) data.actualEnd = body.actualEnd ? parseDateStr(body.actualEnd) : null;
      const actualStart = (data.actualStart as Date | null | undefined) !== undefined ? (data.actualStart as Date | null) : task.actualStart;
      const actualEnd = (data.actualEnd as Date | null | undefined) !== undefined ? (data.actualEnd as Date | null) : task.actualEnd;
      if (actualStart && actualEnd && actualEnd < actualStart) throw new HttpError(400, 'actualEndBeforeStart');
      if (body.actualStart !== undefined || body.actualEnd !== undefined) assertNotFuture(actualStart, actualEnd);
      // Keep the status in line with the actual dates.
      const progress = (data.progress as number | undefined) ?? task.progress;
      // Started work keeps its actual start; set the progress back to 0% to clear it.
      if (body.actualStart !== undefined && !actualStart && progress > 0) throw new HttpError(400, 'actualStartRequired');
      // A finished task needs its actual end; lowering the progress is how it is reopened.
      if (body.actualEnd !== undefined && !actualEnd && progress === 100) throw new HttpError(400, 'actualEndRequiredWhenDone');
      if (actualEnd && progress < 100) Object.assign(data, { progress: 100, status: 'DONE', actualStart: actualStart ?? actualEnd, completedAt: task.completedAt ?? new Date() });
      else if (actualStart && progress === 0 && !actualEnd) Object.assign(data, { status: 'IN_PROGRESS' });
    }

    const calendar = await loadCalendar(project);
    await prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id: task.id }, data });
      await syncAncestors(tx, task.parentId, calendar, { userId: req.user!.id, reason: body.reason || null });
    });
    await respondWithTasks(res, project);
  }),
);

tasksRouter.get(
  '/:id/plan-history',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    await getProjectForUser(req.user!, task.projectId, 'taskNotFound');
    const changes = await prisma.taskPlanChange.findMany({
      where: { taskId: task.id },
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { username: true, displayName: true } } },
    });
    res.json(
      changes.map((c) => ({
        id: c.id,
        oldStart: toDateStr(c.oldStart),
        oldEnd: toDateStr(c.oldEnd),
        newStart: toDateStr(c.newStart),
        newEnd: toDateStr(c.newEnd),
        reason: c.reason,
        user: c.user ? c.user.displayName ?? c.user.username : null,
        createdAt: c.createdAt,
      })),
    );
  }),
);

tasksRouter.post(
  '/:id/complete',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project, canManage } = await getProjectForUser(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    if (!canManage && !isAssignee(req.user!, task)) {
      throw new HttpError(403, 'completeOnlyOwnTasks');
    }
    // Completing a parent cascades to other people's tasks, so only managers may do it.
    if (!canManage && task.children.length > 0) throw new HttpError(403, 'completeParentManagerOnly');
    if (task.status === 'CANCELLED') throw new HttpError(400, 'taskCancelled');
    if (task.status === 'DONE') throw new HttpError(400, 'taskAlreadyComplete');
    if (await cancelledAncestor(task.parentId)) throw new HttpError(400, 'parentCancelled');
    const calendar = await loadCalendar(project);
    await prisma.$transaction(async (tx) => {
      // Completing a parent completes every unfinished task beneath it.
      const ids = await subtreeIds(tx, task.id);
      // Cancelled sub-tasks stay cancelled.
      const pending = await tx.task.findMany({ where: { id: { in: ids }, status: { notIn: ['DONE', 'CANCELLED'] } } });
      for (const t of pending) {
        await tx.task.update({ where: { id: t.id }, data: progressFields(t, 100) });
      }
      // Re-derive bottom-up: deepest tasks were pushed last.
      for (const id of [...ids].reverse()) await syncAncestors(tx, id, calendar);
      await syncAncestors(tx, task.parentId, calendar);
    }, { timeout: 60_000 });
    await respondWithTasks(res, project);
  }),
);

/** The task and every task beneath it, parents before their children. */
async function subtreeIds(tx: Prisma.TransactionClient, rootId: number) {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    const children = await tx.task.findMany({ where: { parentId: ids[i] }, select: { id: true } });
    ids.push(...children.map((c) => c.id));
  }
  return ids;
}

// Cancel: the work will not be delivered. Unlike delete, the task stays on the plan and in reports
// with its reason; it just stops counting towards progress and lateness. Finished sub-tasks stay done.
tasksRouter.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project } = await requireManage(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    const { reason } = parse(z.object({ reason: z.string().trim().min(1, 'cancelReasonRequired').max(500) }), req.body);
    if (task.status === 'DONE') throw new HttpError(400, 'taskAlreadyDone');
    // Keep the first reason: cancelling again would overwrite who stopped the work and why.
    if (task.cancelledAt) throw new HttpError(400, 'taskAlreadyCancelled');
    const calendar = await loadCalendar(project);
    await prisma.$transaction(async (tx) => {
      const ids = await subtreeIds(tx, task.id);
      const stamp = { cancelledAt: new Date(), cancelReason: reason, cancelledById: req.user!.id };
      const rows = await tx.task.findMany({ where: { id: { in: ids } }, include: { _count: { select: { children: true } } } });
      for (const row of rows) {
        // The task itself is always marked; beneath it only work that is not finished (or already cancelled).
        if (row.id !== task.id && (row.status === 'DONE' || row.cancelledAt)) continue;
        const leaf = row._count.children === 0;
        await tx.task.update({ where: { id: row.id }, data: { ...stamp, ...(leaf ? { status: 'CANCELLED', actualEnd: null, completedAt: null } : {}) } });
      }
      for (const id of [...ids].reverse()) await syncAncestors(tx, id, calendar);
      await syncAncestors(tx, task.parentId, calendar);
    }, { timeout: 60_000 });
    await respondWithTasks(res, project);
  }),
);

// Restore a cancelled task (and what was cancelled beneath it). Parents cancelled as a whole are
// reopened too, so the restored work counts again.
tasksRouter.post(
  '/:id/restore',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project } = await requireManage(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    if (task.status !== 'CANCELLED' && !task.cancelledAt) throw new HttpError(400, 'taskNotCancelled');
    const calendar = await loadCalendar(project);
    await prisma.$transaction(async (tx) => {
      const ids = await subtreeIds(tx, task.id);
      const clear = { cancelledAt: null, cancelReason: null, cancelledById: null };
      const rows = await tx.task.findMany({ where: { id: { in: ids } }, include: { _count: { select: { children: true } } } });
      for (const row of rows) {
        if (!row.cancelledAt && row.status !== 'CANCELLED') continue;
        const leaf = row._count.children === 0;
        await tx.task.update({ where: { id: row.id }, data: { ...clear, ...(leaf ? restoredFields(row) : {}) } });
      }
      for (let parentId = task.parentId; parentId !== null; ) {
        const parent = await tx.task.findUniqueOrThrow({ where: { id: parentId }, select: { id: true, parentId: true, cancelledAt: true } });
        if (parent.cancelledAt) await tx.task.update({ where: { id: parent.id }, data: clear });
        parentId = parent.parentId;
      }
      for (const id of [...ids].reverse()) await syncAncestors(tx, id, calendar);
      await syncAncestors(tx, task.parentId, calendar);
    }, { timeout: 60_000 });
    await respondWithTasks(res, project);
  }),
);

// Moves a task to another position among its siblings (same parent). WBS numbers follow the new order.
tasksRouter.post(
  '/:id/move',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project } = await requireManage(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    const { index } = parse(z.object({ index: z.number().int().min(0) }), req.body);
    await prisma.$transaction(async (tx) => {
      const siblings = await tx.task.findMany({
        where: { projectId: task.projectId, parentId: task.parentId },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true, sortOrder: true },
      });
      const order = siblings.filter((s) => s.id !== task.id).map((s) => s.id);
      order.splice(Math.min(index, order.length), 0, task.id);
      // Renumber 1..n; only rows whose number changes are written.
      const current = new Map(siblings.map((s) => [s.id, s.sortOrder]));
      for (const [i, id] of order.entries()) {
        if (current.get(id) !== i + 1) await tx.task.update({ where: { id }, data: { sortOrder: i + 1 } });
      }
    });
    await respondWithTasks(res, project);
  }),
);

tasksRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project } = await requireManage(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    const calendar = await loadCalendar(project);
    await prisma.$transaction(async (tx) => {
      await tx.task.delete({ where: { id: task.id } });
      await syncAncestors(tx, task.parentId, calendar, { userId: req.user!.id, reason: `Sub-task deleted: ${task.name}` });
    });
    // Files attached to the deleted tasks
    sweepOrphanFiles().catch((e) => console.error('Removing attached files failed', e));
    await respondWithTasks(res, project);
  }),
);

// ---------- Per-task baseline history ----------

const createBaselineSchema = z.object({
  label: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

const listBaselineInclude = { savedBy: { select: { username: true, displayName: true } } } as const;
const serializeBaseline = (b: { id: number; version: number; planStart: Date; planEnd: Date; label: string | null; note: string | null; savedAt: Date; savedBy: { username: string; displayName: string | null } | null; deletedAt: Date | null }) => ({
  id: b.id,
  version: b.version,
  planStart: toDateStr(b.planStart),
  planEnd: toDateStr(b.planEnd),
  label: b.label,
  note: b.note,
  savedAt: b.savedAt,
  savedBy: b.savedBy ? b.savedBy.displayName ?? b.savedBy.username : null,
  deletedAt: b.deletedAt,
});

tasksRouter.get(
  '/:id/baselines',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    await getProjectForUser(req.user!, task.projectId, 'taskNotFound');
    const rows = await prisma.taskBaseline.findMany({
      where: { taskId: task.id, deletedAt: null },
      orderBy: { version: 'desc' },
      include: listBaselineInclude,
    });
    res.json(rows.map(serializeBaseline));
  }),
);

tasksRouter.post(
  '/:id/baselines',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project } = await requireManage(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    const body = parse(createBaselineSchema, req.body ?? {});
    // Parents mirror their children; baselining a parent means baselining its whole subtree so
    // the roll-up dates line up with the sub-task plans.
    const { latest } = await prisma.$transaction(async (tx) => {
      const ids = await subtreeIds(tx, task.id);
      const tasks = await tx.task.findMany({ where: { id: { in: ids } }, select: { id: true, planStart: true, planEnd: true } });
      let newest: Awaited<ReturnType<typeof addTaskBaseline>> | null = null;
      for (const t of tasks) {
        newest = await addTaskBaseline(tx, t.id, t.planStart, t.planEnd, req.user!.id, {
          label: body.label || null,
          note: body.note || null,
        });
      }
      // Mark the project as "has a baseline" so the workspace header and change-reason gate light up.
      await tx.project.update({ where: { id: project.id }, data: { baselineAt: new Date() } });
      return { latest: newest };
    });
    if (!latest) throw new HttpError(500, 'baselineCreateFailed');
    res.status(201).json({
      id: latest.id,
      version: latest.version,
      planStart: toDateStr(latest.planStart),
      planEnd: toDateStr(latest.planEnd),
      label: latest.label,
      note: latest.note,
      savedAt: latest.savedAt,
      savedBy: req.user!.displayName ?? req.user!.username,
      deletedAt: latest.deletedAt,
    });
  }),
);

tasksRouter.delete(
  '/:id/baselines/:version',
  asyncHandler(async (req, res) => {
    const task = await loadTask(parse(idParam, req.params.id));
    const { project } = await requireManage(req.user!, task.projectId, 'taskNotFound');
    assertProjectOpen(project);
    const version = parse(idParam, req.params.version);
    const { found, remaining } = await prisma.$transaction((tx) => deleteTaskBaseline(tx, task.id, version));
    if (!found) throw new HttpError(404, 'baselineNotFound');
    if (!remaining) {
      const anyLeft = await prisma.task.count({ where: { projectId: project.id, baselineStart: { not: null } } });
      if (!anyLeft) await prisma.project.update({ where: { id: project.id }, data: { baselineAt: null } });
    }
    res.status(204).end();
  }),
);
