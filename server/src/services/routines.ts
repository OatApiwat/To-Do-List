import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { appDateOf, buildCalendar, toDateStr, todayUtc, type WorkCalendar } from '../lib/dates.js';
import { occurrences, occurrenceStatus, type RoutineRule } from '../lib/routines.js';
import type { AuthUser } from '../middleware/auth.js';

/** Routines use the company calendar: weekends off plus the holidays in Settings. */
export async function loadRoutineCalendar(): Promise<WorkCalendar> {
  const holidays = await prisma.holiday.findMany({ select: { date: true, repeat: true, repeatUntil: true } });
  return buildCalendar(true, holidays);
}

/** Admins and executives see every routine; others see the ones they own or are assigned to. */
export function visibleRoutinesWhere(user: AuthUser): Prisma.RoutineWhereInput {
  if (user.role === 'ADMIN' || user.role === 'EXECUTIVE') return {};
  return { OR: [{ ownerId: user.id }, { assignees: { some: { pic: { userId: user.id } } } }] };
}

type RoutineAccess = { ownerId: number; assignees: { pic: { userId: number | null } }[] };

export const canEditRoutine = (user: AuthUser, r: { ownerId: number }) =>
  user.role === 'ADMIN' || (user.role !== 'EXECUTIVE' && r.ownerId === user.id);

export const canCompleteRoutine = (user: AuthUser, r: RoutineAccess) =>
  canEditRoutine(user, r) || (user.role !== 'EXECUTIVE' && r.assignees.some((a) => a.pic.userId === user.id));

type CompletionRow = { dueDate: Date; completedAt: Date; note: string | null; user: { username: string; displayName: string | null } | null };

/** Due dates in a range with their status and who completed them. */
export function occurrenceList(
  rule: RoutineRule & { createdAt?: Date },
  completions: CompletionRow[],
  from: Date,
  to: Date,
  calendar: WorkCalendar,
  today = todayUtc(),
) {
  const done = new Map(completions.map((c) => [toDateStr(c.dueDate), c]));
  // Rounds due before the routine was created never count as missed (unless someone ticked them).
  const tracked = rule.createdAt ? appDateOf(rule.createdAt) : null;
  const dates = occurrences(rule, from, to, calendar).filter((due) => !tracked || due >= tracked || done.has(toDateStr(due)));
  return dates.map((due) => {
    const c = done.get(toDateStr(due));
    return {
      dueDate: toDateStr(due),
      status: occurrenceStatus(due, today, c ? appDateOf(c.completedAt) : null),
      completedAt: c?.completedAt ?? null,
      completedBy: c?.user ? c.user.displayName ?? c.user.username : null,
      note: c?.note ?? null,
    };
  });
}
