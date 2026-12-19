import { Router } from 'express';
import { prisma } from '../db.js';
import { toDateStr, todayUtc } from '../lib/dates.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth } from '../middleware/auth.js';
import { loadRoutineCalendar, occurrenceList } from '../services/routines.js';
import { parseDateStr } from '../lib/dates.js';

/** Missed routine rounds stay on the daily list for this many days. */
const ROUTINE_LOOKBACK_DAYS = 14;

export const meRouter = Router();
meRouter.use(requireAuth());

/**
 * Daily Task: unfinished leaf tasks assigned to the signed-in user's PIC that are scheduled
 * for today, due today, or already overdue.
 */
meRouter.get(
  '/daily-tasks',
  asyncHandler(async (req, res) => {
    const today = todayUtc();
    const tasks = await prisma.task.findMany({
      where: {
        status: { notIn: ['DONE', 'CANCELLED'] },
        planStart: { lte: today },
        children: { none: {} },
        assignees: { some: { pic: { userId: req.user!.id } } },
        // On-hold work is paused, so it does not show up as something to do today.
        project: { status: 'ACTIVE' },
      },
      include: { project: { select: { id: true, name: true } }, parent: { select: { name: true } } },
      orderBy: [{ planEnd: 'asc' }, { name: 'asc' }],
    });
    const linkedPic = await prisma.pic.findUnique({ where: { userId: req.user!.id }, select: { id: true } });

    // Routine rounds due today or recently missed: routines assigned to me, or mine with nobody assigned.
    const since = new Date(today.getTime() - ROUTINE_LOOKBACK_DAYS * 86_400_000);
    const [routines, calendar] = await Promise.all([
      prisma.routine.findMany({
        where: {
          isActive: true,
          startDate: { lte: today },
          OR: [{ assignees: { some: { pic: { userId: req.user!.id } } } }, { ownerId: req.user!.id, assignees: { none: {} } }],
        },
        include: { completions: { where: { dueDate: { gte: since } }, include: { user: { select: { username: true, displayName: true } } } } },
      }),
      loadRoutineCalendar(),
    ]);
    const routineItems = routines.flatMap((r) =>
      occurrenceList(
        { ...r, monthDay: r.frequency === 'MONTHLY' ? r.monthDay : null, createdAt: r.createdAt },
        r.completions,
        since,
        today,
        calendar,
        today,
      )
        .filter((o) => o.status === 'MISSED' || o.status === 'DUE_TODAY')
        .map((o) => ({ routineId: r.id, name: r.name, dueDate: o.dueDate, bucket: o.status === 'MISSED' ? 'OVERDUE' : 'DUE_TODAY' })),
    );
    routineItems.sort((a, b) => (parseDateStr(a.dueDate) < parseDateStr(b.dueDate) ? -1 : 1));

    res.json({
      today: toDateStr(today),
      hasPic: !!linkedPic,
      routines: routineItems,
      tasks: tasks.map((t) => ({
        id: t.id,
        name: t.name,
        parentName: t.parent?.name ?? null,
        project: t.project,
        planStart: toDateStr(t.planStart),
        planEnd: toDateStr(t.planEnd),
        progress: t.progress,
        status: t.status,
        bucket: t.planEnd < today ? 'OVERDUE' : t.planEnd.getTime() === today.getTime() ? 'DUE_TODAY' : 'ONGOING',
      })),
    });
  }),
);
