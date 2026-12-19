import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { buildCalendar, toDateStr, todayUtc, workingDays } from '../lib/dates.js';
import { projectHealth } from '../lib/health.js';
import { idParam } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { blockReadOnly, requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';
import { assertProjectOpen, canManageProject, getProjectForUser, isOwnerOrAdmin, requireManage, visibleProjectsWhere } from '../services/access.js';
import { buildTasksWorkbook } from '../services/exportExcel.js';
import { listProjectTasks, loadCalendar, resyncProject, startDueWork } from '../services/taskService.js';
import { picInclude, seesPicEmail, serializePic } from './pics.js';
import { sweepOrphanFiles } from './attachments.js';

export const projectsRouter = Router();
projectsRouter.use(requireAuth(), blockReadOnly);

const statusSchema = z.enum(['ACTIVE', 'ON_HOLD', 'DONE', 'ARCHIVED']);

const projectSchema = z.object({
  name: z.string().trim().min(1, 'projectNameRequired').max(200),
  description: z.string().trim().max(5000).nullable().optional(),
  status: statusSchema.optional(),
  excludeWeekends: z.boolean().optional(),
  assigneeIds: z.array(z.number().int().positive()).optional(),
  /** Co-managers (user ids); they manage the project like its owner. */
  managerIds: z.array(z.number().int().positive()).max(50).optional(),
});

/** Project names are unique (ignoring case), so reports and exports never mix two projects up. */
async function assertNameFree(name: string, exceptId?: number) {
  const clash = await prisma.project.findFirst({ where: { name: { equals: name, mode: 'insensitive' }, ...(exceptId && { id: { not: exceptId } }) }, select: { id: true } });
  if (clash) throw new HttpError(409, 'projectNameTaken');
}

const userBrief = { select: { id: true, username: true, displayName: true, role: true } } as const;

const projectInclude = {
  owner: userBrief,
  managers: { include: { user: userBrief } },
  assignees: { include: { pic: { include: picInclude } } },
} as const;

type ManagerRow = { user: { id: number; username: string; displayName: string | null; role: string } };
const serializeManagers = (managers: ManagerRow[]) => managers.map((m) => m.user);

/** Co-managers must be active users who can change things (not Executives), other than the owner. */
async function checkManagers(managerIds: number[], ownerId: number) {
  const ids = [...new Set(managerIds)].filter((id) => id !== ownerId);
  if (!ids.length) return ids;
  const ok = await prisma.user.count({ where: { id: { in: ids }, isActive: true, role: { not: 'EXECUTIVE' } } });
  if (ok !== ids.length) throw new HttpError(400, 'invalidManager');
  return ids;
}

projectsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const today = todayUtc();
    await startDueWork();
    const [projects, holidays] = await Promise.all([
      prisma.project.findMany({
        where: visibleProjectsWhere(user),
        include: {
          ...projectInclude,
          tasks: { select: { id: true, parentId: true, planStart: true, planEnd: true, progress: true, status: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.holiday.findMany({ select: { date: true, repeat: true, repeatUntil: true } }),
    ]);

    res.json(
      projects.map(({ tasks, assignees, managers, ...project }) => {
        const calendar = buildCalendar(project.excludeWeekends, holidays);
        const roots = tasks.filter((t) => t.parentId === null);
        // Counts use leaf tasks only so a parent and its sub-tasks are not counted twice.
        const parentIds = new Set(tasks.map((t) => t.parentId));
        const allLeaves = tasks.filter((t) => !parentIds.has(t.id));
        const leaves = allLeaves.filter((t) => t.status !== 'CANCELLED');
        const health = projectHealth(
          leaves.map((t) => ({
            planStart: t.planStart,
            planEnd: t.planEnd,
            progress: t.progress,
            done: t.status === 'DONE',
            delayed: t.status !== 'DONE' && t.planEnd < today,
            weight: Math.max(1, workingDays(t.planStart, t.planEnd, calendar)),
          })),
          today,
          project.status === 'ACTIVE',
        );
        const starts = roots.map((t) => t.planStart.getTime());
        const ends = roots.map((t) => t.planEnd.getTime());
        return {
          ...project,
          assignees: assignees.map((a) => serializePic(a.pic, seesPicEmail(user))),
          managers: serializeManagers(managers),
          canManage: canManageProject(user, { ownerId: project.ownerId, managers }),
          isOwner: isOwnerOrAdmin(user, project),
          // One overall % everywhere: leaf tasks weighted by working days, the same figure the roll-ups give.
          progress: health.actualProgress,
          taskCount: leaves.length,
          doneCount: leaves.filter((t) => t.status === 'DONE').length,
          delayedCount: leaves.filter((t) => t.status !== 'DONE' && t.planEnd < today).length,
          cancelledCount: allLeaves.length - leaves.length,
          planStart: starts.length ? toDateStr(new Date(Math.min(...starts))) : null,
          planEnd: ends.length ? toDateStr(new Date(Math.max(...ends))) : null,
          ...health,
        };
      }),
    );
  }),
);

// People who can own or co-manage a project, for the project form's pickers.
projectsRouter.get(
  '/people',
  requireRole('ADMIN', 'PM'),
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      where: { isActive: true, role: { not: 'EXECUTIVE' } },
      select: userBrief.select,
      orderBy: [{ displayName: 'asc' }, { username: 'asc' }],
    });
    res.json(users);
  }),
);

projectsRouter.post(
  '/',
  requireRole('ADMIN', 'PM'),
  asyncHandler(async (req, res) => {
    const { assigneeIds = [], managerIds = [], ...body } = parse(projectSchema, req.body);
    // A new project has no work yet, so it cannot start out finished or archived.
    if (body.status === 'DONE' || body.status === 'ARCHIVED') throw new HttpError(400, 'newProjectStatus');
    await assertNameFree(body.name);
    const managers = await checkManagers(managerIds, req.user!.id);
    const project = await prisma.project.create({
      data: {
        ...body,
        ownerId: req.user!.id,
        assignees: { create: assigneeIds.map((picId) => ({ picId })) },
        managers: { create: managers.map((userId) => ({ userId })) },
      },
    });
    res.status(201).json(project);
  }),
);

projectsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const { canManage, project: access } = await getProjectForUser(req.user!, id);
    const project = await prisma.project.findUniqueOrThrow({ where: { id }, include: projectInclude });
    res.json({
      ...project,
      assignees: project.assignees.map((a) => serializePic(a.pic, seesPicEmail(req.user!))),
      managers: serializeManagers(project.managers),
      canManage,
      isOwner: isOwnerOrAdmin(req.user!, access),
    });
  }),
);

projectsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const { project: before } = await requireManage(req.user!, id);
    const { assigneeIds, managerIds, ownerId, ...body } = parse(
      projectSchema.partial().extend({ ownerId: z.number().int().positive().optional() }),
      req.body,
    );
    if (body.name !== undefined && body.name !== before.name) await assertNameFree(body.name, id);
    const ownerChanges = ownerId !== undefined && ownerId !== before.ownerId;
    // Only the owner or an admin may hand the project over (or change who co-manages it).
    if ((ownerChanges || managerIds) && !isOwnerOrAdmin(req.user!, before)) throw new HttpError(403, 'ownerOrAdminOnly');
    if (ownerChanges) {
      const next = await prisma.user.findUnique({ where: { id: ownerId }, select: { role: true, isActive: true } });
      if (!next || !next.isActive || (next.role !== 'PM' && next.role !== 'ADMIN')) throw new HttpError(400, 'invalidOwner');
    }
    // Closing a project as done needs every task finished or cancelled first.
    if (body.status === 'DONE' && before.status !== 'DONE') {
      const open = await prisma.task.count({ where: { projectId: id, children: { none: {} }, status: { notIn: ['DONE', 'CANCELLED'] } } });
      if (open) throw new HttpError(400, 'projectHasOpenTasks', { n: open });
    }
    const newOwner = ownerChanges ? ownerId : before.ownerId;
    // The previous owner stays on as a co-manager so they don't lose access by surprise.
    let managers = managerIds ?? (ownerChanges ? [...before.managers.map((m) => m.userId), before.ownerId] : undefined);
    if (managers) managers = await checkManagers(managers, newOwner);
    const project = await prisma.project.update({
      where: { id },
      data: {
        ...body,
        ...(ownerChanges && { ownerId: newOwner }),
        ...(assigneeIds && {
          assignees: { deleteMany: {}, create: assigneeIds.map((picId) => ({ picId })) },
        }),
        ...(managers && { managers: { deleteMany: {}, create: managers.map((userId) => ({ userId })) } }),
      },
    });
    // Working days changed, so parent progress weights change too.
    if (before.excludeWeekends !== project.excludeWeekends) await resyncProject(id);
    res.json(project);
  }),
);

projectsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const { project } = await requireManage(req.user!, id);
    if (!isOwnerOrAdmin(req.user!, project)) throw new HttpError(403, 'ownerOrAdminOnly');
    await prisma.project.delete({ where: { id } });
    // Files attached to its tasks
    sweepOrphanFiles().catch((e) => console.error('Removing attached files failed', e));
    res.status(204).end();
  }),
);

// Baseline: snapshot every task's current plan so later changes show as slip against it.
// Each task gets a new row in task_baselines (version = per-task counter); the plan dates are
// also mirrored onto tasks.baseline_* so slip calc stays fast.
projectsRouter.post(
  '/:id/baseline',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    assertProjectOpen((await requireManage(req.user!, id)).project);
    const baselineAt = new Date();
    const body = (req.body ?? {}) as { label?: string; note?: string };
    await prisma.$transaction(async (tx) => {
      const tasks = await tx.task.findMany({
        where: { projectId: id },
        select: { id: true, planStart: true, planEnd: true },
      });
      // One aggregate per task keeps the query count at O(n); version starts after the task's current max.
      const maxes = await tx.taskBaseline.groupBy({
        by: ['taskId'],
        where: { taskId: { in: tasks.map((t) => t.id) } },
        _max: { version: true },
      });
      const nextVersion = new Map(maxes.map((m) => [m.taskId, (m._max.version ?? 0) + 1]));
      await tx.taskBaseline.createMany({
        data: tasks.map((t) => ({
          taskId: t.id,
          version: nextVersion.get(t.id) ?? 1,
          planStart: t.planStart,
          planEnd: t.planEnd,
          label: body.label?.trim() || 'Project baseline',
          note: body.note?.trim() || null,
          savedById: req.user!.id,
          savedAt: baselineAt,
        })),
      });
      await tx.$executeRaw`UPDATE tasks SET baseline_start = plan_start, baseline_end = plan_end WHERE project_id = ${id}`;
      await tx.project.update({ where: { id }, data: { baselineAt } });
    });
    res.json({ baselineAt });
  }),
);

// Removes every baseline version in the project (soft delete) and clears tasks.baseline_*.
projectsRouter.delete(
  '/:id/baseline',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    assertProjectOpen((await requireManage(req.user!, id)).project);
    const now = new Date();
    await prisma.$transaction([
      prisma.taskBaseline.updateMany({
        where: { task: { projectId: id }, deletedAt: null },
        data: { deletedAt: now },
      }),
      prisma.task.updateMany({ where: { projectId: id }, data: { baselineStart: null, baselineEnd: null } }),
      prisma.project.update({ where: { id }, data: { baselineAt: null } }),
    ]);
    res.status(204).end();
  }),
);

// Every plan change in the project (newest first), for the executive report.
projectsRouter.get(
  '/:id/plan-changes',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    await getProjectForUser(req.user!, id);
    const changes = await prisma.taskPlanChange.findMany({
      where: { task: { projectId: id } },
      orderBy: { createdAt: 'desc' },
      take: 5000, // safety cap; the report's counts need the whole history
      include: { user: { select: { username: true, displayName: true } }, task: { select: { id: true, name: true } } },
    });
    res.json(
      changes.map((c) => ({
        id: c.id,
        taskId: c.task.id,
        taskName: c.task.name,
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

projectsRouter.get(
  '/:id/tasks',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const { project } = await getProjectForUser(req.user!, id);
    await startDueWork([id]);
    res.json(await listProjectTasks(id, await loadCalendar(project)));
  }),
);

projectsRouter.get(
  '/:id/export/excel',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const { project } = await getProjectForUser(req.user!, id);
    await startDueWork([id]);
    const tasks = await listProjectTasks(id, await loadCalendar(project));
    // Exports are always in English, whatever language the screen uses.
    const attachments = await prisma.taskAttachment.findMany({ where: { task: { projectId: id } }, select: { taskId: true, fileName: true }, orderBy: { createdAt: 'asc' } });
    const files = new Map<number, string[]>();
    for (const a of attachments) files.set(a.taskId, [...(files.get(a.taskId) ?? []), a.fileName]);
    const buffer = await buildTasksWorkbook(project.name, tasks, 'en', files);
    const fileName = `${project.name.replace(/[\\/:*?"<>|]+/g, '_')}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="project-${id}.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    res.send(buffer);
  }),
);
