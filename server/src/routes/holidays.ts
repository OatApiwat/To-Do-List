import { Router } from 'express';
import type { Holiday } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import { parseDateStr, toDateStr } from '../lib/dates.js';
import { dateStr, idParam } from '../lib/schemas.js';
import { resyncAllProjects } from '../services/taskService.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';

export const holidaysRouter = Router();

const serializeHoliday = (h: Holiday) => ({ ...h, date: toDateStr(h.date), repeatUntil: toDateStr(h.repeatUntil) });
holidaysRouter.use(requireAuth());

holidaysRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const holidays = await prisma.holiday.findMany({ orderBy: { date: 'asc' } });
    res.json(holidays.map(serializeHoliday));
  }),
);

holidaysRouter.post(
  '/',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        date: dateStr,
        name: z.string().trim().max(100).nullable().optional(),
        repeat: z.enum(['NONE', 'WEEKLY', 'YEARLY']).default('NONE'),
        repeatUntil: dateStr.nullable().optional(),
      }),
      req.body,
    );
    if (body.repeat !== 'NONE' && body.repeatUntil && body.repeatUntil < body.date) throw new HttpError(400, 'repeatUntilBeforeStart');
    const date = parseDateStr(body.date);
    if (await prisma.holiday.findUnique({ where: { date } })) {
      throw new HttpError(409, 'holidayExists');
    }
    const holiday = await prisma.holiday.create({
      data: {
        date,
        name: body.name || null,
        repeat: body.repeat,
        repeatUntil: body.repeat !== 'NONE' && body.repeatUntil ? parseDateStr(body.repeatUntil) : null,
      },
    });
    await resyncAllProjects();
    res.status(201).json(serializeHoliday(holiday));
  }),
);

holidaysRouter.delete(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    await prisma.holiday.delete({ where: { id: parse(idParam, req.params.id) } });
    await resyncAllProjects();
    res.status(204).end();
  }),
);
