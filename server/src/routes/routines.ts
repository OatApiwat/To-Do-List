import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { parseDateStr, toDateStr, todayUtc } from '../lib/dates.js';
import { nextOccurrences, occurrences, type RoutineRule } from '../lib/routines.js';
import { dateStr, idParam } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { blockReadOnly, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';
import { canCompleteRoutine, canEditRoutine, loadRoutineCalendar, occurrenceList, visibleRoutinesWhere } from '../services/routines.js';

export const routinesRouter = Router();
routinesRouter.use(requireAuth(), blockReadOnly);

const DAY_MS = 86_400_000;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);

const ruleShape = {
  frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
  interval: z.number().int().min(1).max(52).default(1),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  monthDay: z.number().int().min(0).max(31).nullable().default(null),
  workdaysOnly: z.boolean().default(true),
  startDate: dateStr,
  endDate: dateStr.nullable().optional(),
};

const checkRule = (r: { frequency: string; weekdays: number[]; monthDay: number | null; startDate: string; endDate?: string | null }) =>
  (r.frequency !== 'WEEKLY' || r.weekdays.length > 0) && (r.frequency !== 'MONTHLY' || r.monthDay !== null) && (!r.endDate || r.endDate >= r.startDate);

const ruleSchema = z.object(ruleShape).refine(checkRule, { message: 'routineRuleInvalid' });

const routineSchema = z
  .object({
    name: z.string().trim().min(1, 'nameRequired').max(200),
    description: z.string().trim().max(5000).nullable().optional(),
    isActive: z.boolean().optional(),
    assigneeIds: z.array(z.number().int().positive()).max(100).default([]),
    ...ruleShape,
  })
  .refine(checkRule, { message: 'routineRuleInvalid' });

type RuleInput = z.infer<typeof ruleSchema>;
const toRule = (r: Omit<RuleInput, 'startDate' | 'endDate'> & { startDate: string | Date; endDate?: string | Date | null }): RoutineRule => ({
  frequency: r.frequency,
  interval: r.interval,
  weekdays: [...new Set(r.weekdays)].sort(),
  monthDay: r.frequency === 'MONTHLY' ? r.monthDay : null,
  workdaysOnly: r.workdaysOnly,
  startDate: typeof r.startDate === 'string' ? parseDateStr(r.startDate) : r.startDate,
  endDate: r.endDate ? (typeof r.endDate === 'string' ? parseDateStr(r.endDate) : r.endDate) : null,
});

const routineInclude = {
  owner: { select: { id: true, username: true, displayName: true } },
  assignees: { include: { pic: { select: { id: true, name: true, userId: true } } } },
} as const;

async function loadRoutine(user: Parameters<typeof visibleRoutinesWhere>[0], id: number) {
  const routine = await prisma.routine.findFirst({ where: { id, ...visibleRoutinesWhere(user) }, include: routineInclude });
  if (!routine) throw new HttpError(404, 'routineNotFound');
  return routine;
}

/**
 * Regular users run routines for themselves: they may assign only their own PIC. PMs and admins
 * may assign anyone. Only active PICs can be picked.
 */
async function checkRoutineAssignees(user: { id: number; role: string }, ids: number[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return unique;
  const pics = await prisma.pic.findMany({ where: { id: { in: unique }, isActive: true }, select: { userId: true } });
  if (pics.length !== unique.length) throw new HttpError(400, 'invalidAssignee');
  if (user.role === 'USER' && pics.some((p) => p.userId !== user.id)) throw new HttpError(403, 'routineAssignSelfOnly');
  return unique;
}

/** How far back the list looks for on-time / late / missed counts. */
const STATS_DAYS = 90;

routinesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const today = todayUtc();
    const since = addDays(today, -STATS_DAYS);
    const [routines, calendar] = await Promise.all([
      prisma.routine.findMany({
        where: visibleRoutinesWhere(user),
        include: { ...routineInclude, completions: { where: { dueDate: { gte: since } }, include: { user: { select: { username: true, displayName: true } } } } },
        orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      }),
      loadRoutineCalendar(),
    ]);
    res.json(
      routines.map(({ completions, ...r }) => {
        const rule = toRule(r);
        const past = occurrenceList({ ...rule, createdAt: r.createdAt }, completions, since, today, calendar, today);
        const next = r.isActive ? nextOccurrences(rule, addDays(today, 1), 1, calendar)[0] : undefined;
        const todayItem = past.at(-1)?.dueDate === toDateStr(today) ? past.at(-1) : undefined;
        return {
          ...serialize(r),
          canEdit: canEditRoutine(user, r),
          canComplete: canCompleteRoutine(user, r),
          // Today's round if there is one (done or not), otherwise the next one.
          // A paused routine has no next round.
          nextDue: !r.isActive ? null : todayItem && todayItem.status === 'DUE_TODAY' ? todayItem.dueDate : next ? toDateStr(next) : null,
          recent: past.slice(-8),
          stats: {
            onTime: past.filter((o) => o.status === 'DONE').length,
            late: past.filter((o) => o.status === 'DONE_LATE').length,
            missed: past.filter((o) => o.status === 'MISSED').length,
          },
        };
      }),
    );
  }),
);

function serialize(r: Awaited<ReturnType<typeof loadRoutine>>) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    frequency: r.frequency,
    interval: r.interval,
    weekdays: r.weekdays,
    monthDay: r.monthDay,
    workdaysOnly: r.workdaysOnly,
    startDate: toDateStr(r.startDate),
    endDate: toDateStr(r.endDate),
    isActive: r.isActive,
    owner: r.owner,
    assignees: r.assignees.map((a) => ({ id: a.pic.id, name: a.pic.name })),
  };
}

// Next due dates for a rule being edited (the form's preview).
routinesRouter.post(
  '/preview',
  asyncHandler(async (req, res) => {
    const rule = toRule(parse(ruleSchema, req.body));
    const today = todayUtc();
    const from = rule.startDate > today ? rule.startDate : today;
    const dates = nextOccurrences(rule, from, 6, await loadRoutineCalendar());
    res.json(dates.map(toDateStr));
  }),
);

routinesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { assigneeIds: picked, ...body } = parse(routineSchema, req.body);
    const assigneeIds = await checkRoutineAssignees(req.user!, picked);
    const rule = toRule(body);
    const routine = await prisma.routine.create({
      data: {
        name: body.name,
        description: body.description || null,
        isActive: body.isActive ?? true,
        ...rule,
        ownerId: req.user!.id,
        assignees: { create: assigneeIds.map((picId) => ({ picId })) },
      },
    });
    res.status(201).json({ id: routine.id });
  }),
);

routinesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const existing = await loadRoutine(req.user!, id);
    if (!canEditRoutine(req.user!, existing)) throw new HttpError(403, 'routineOwnerOnly');
    const { assigneeIds: picked, ...body } = parse(routineSchema, req.body);
    // Assignees already on the routine may stay; new ones follow the same rule as on create.
    const kept = new Set(existing.assignees.map((a) => a.pic.id));
    await checkRoutineAssignees(req.user!, picked.filter((id) => !kept.has(id)));
    const assigneeIds = [...new Set(picked)];
    await prisma.routine.update({
      where: { id },
      data: {
        name: body.name,
        description: body.description || null,
        isActive: body.isActive ?? existing.isActive,
        ...toRule(body),
        assignees: { deleteMany: {}, create: assigneeIds.map((picId) => ({ picId })) },
      },
    });
    res.json({ id });
  }),
);

routinesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const existing = await loadRoutine(req.user!, id);
    if (!canEditRoutine(req.user!, existing)) throw new HttpError(403, 'routineOwnerOnly');
    await prisma.routine.delete({ where: { id } });
    res.status(204).end();
  }),
);

// Due dates in a range (default: last 60 days to the next 30) with their status.
routinesRouter.get(
  '/:id/occurrences',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const routine = await loadRoutine(req.user!, id);
    const today = todayUtc();
    const q = parse(z.object({ from: dateStr.optional(), to: dateStr.optional() }), req.query);
    const from = q.from ? parseDateStr(q.from) : addDays(today, -60);
    const to = q.to ? parseDateStr(q.to) : addDays(today, 30);
    if (to < from || to.getTime() - from.getTime() > 800 * DAY_MS) throw new HttpError(400, 'badRequest');
    const [completions, calendar] = await Promise.all([
      prisma.routineCompletion.findMany({
        where: { routineId: id, dueDate: { gte: from, lte: to } },
        include: { user: { select: { username: true, displayName: true } } },
      }),
      loadRoutineCalendar(),
    ]);
    res.json(occurrenceList({ ...toRule(routine), createdAt: routine.createdAt }, completions, from, to, calendar, today).reverse());
  }),
);

/** Checks that `date` is one of the routine's due dates. */
async function assertDueDate(routine: Awaited<ReturnType<typeof loadRoutine>>, date: Date) {
  const hit = occurrences(toRule(routine), date, date, await loadRoutineCalendar());
  if (!hit.length) throw new HttpError(400, 'routineNotDue');
}

routinesRouter.put(
  '/:id/completions/:date',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const date = parseDateStr(parse(dateStr, req.params.date));
    const routine = await loadRoutine(req.user!, id);
    if (!canCompleteRoutine(req.user!, routine)) throw new HttpError(403, 'permissionDenied');
    if (!routine.isActive) throw new HttpError(400, 'routinePaused');
    // A round can be ticked on or after its due date, never in advance.
    if (date > todayUtc()) throw new HttpError(400, 'routineNotDueYet');
    await assertDueDate(routine, date);
    const { note } = parse(z.object({ note: z.string().trim().max(500).nullable().optional() }), req.body ?? {});
    await prisma.routineCompletion.upsert({
      where: { routineId_dueDate: { routineId: id, dueDate: date } },
      create: { routineId: id, dueDate: date, userId: req.user!.id, note: note || null },
      update: { note: note || null },
    });
    res.status(204).end();
  }),
);

routinesRouter.delete(
  '/:id/completions/:date',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const date = parseDateStr(parse(dateStr, req.params.date));
    const routine = await loadRoutine(req.user!, id);
    if (!canCompleteRoutine(req.user!, routine)) throw new HttpError(403, 'permissionDenied');
    // Only whoever ticked the round (or someone who can edit the routine) may undo it.
    const completion = await prisma.routineCompletion.findUnique({ where: { routineId_dueDate: { routineId: id, dueDate: date } } });
    if (completion && completion.userId !== req.user!.id && !canEditRoutine(req.user!, routine)) throw new HttpError(403, 'permissionDenied');
    await prisma.routineCompletion.deleteMany({ where: { routineId: id, dueDate: date } });
    res.status(204).end();
  }),
);
