import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';

/**
 * Adds a new baseline version for a single task and (if it is the newest) mirrors its dates onto
 * tasks.baseline_start / _end so slip calc stays a single-column read. Runs inside the caller's
 * transaction so a bulk baseline can commit as one unit.
 */
export async function addTaskBaseline(
  tx: Prisma.TransactionClient,
  taskId: number,
  planStart: Date,
  planEnd: Date,
  savedById: number,
  opts: { label?: string | null; note?: string | null } = {},
) {
  const last = await tx.taskBaseline.aggregate({
    where: { taskId },
    _max: { version: true },
  });
  const version = (last._max.version ?? 0) + 1;
  const row = await tx.taskBaseline.create({
    data: {
      taskId,
      version,
      planStart,
      planEnd,
      label: opts.label || null,
      note: opts.note || null,
      savedById,
    },
  });
  await tx.task.update({
    where: { id: taskId },
    data: { baselineStart: planStart, baselineEnd: planEnd },
  });
  return row;
}

/**
 * Soft-deletes a version. If it was the current active row, the previous non-deleted row (highest
 * remaining version) is promoted back onto tasks.baseline_start / _end.
 * Returns { found: false } when the row is missing or already deleted, otherwise { found: true, remaining }.
 */
export async function deleteTaskBaseline(tx: Prisma.TransactionClient, taskId: number, version: number) {
  const target = await tx.taskBaseline.findUnique({
    where: { taskId_version: { taskId, version } },
  });
  if (!target || target.deletedAt) return { found: false as const, remaining: null };
  await tx.taskBaseline.update({ where: { id: target.id }, data: { deletedAt: new Date() } });

  const remaining = await tx.taskBaseline.findFirst({
    where: { taskId, deletedAt: null },
    orderBy: { version: 'desc' },
  });
  await tx.task.update({
    where: { id: taskId },
    data: { baselineStart: remaining?.planStart ?? null, baselineEnd: remaining?.planEnd ?? null },
  });
  return { found: true as const, remaining };
}
