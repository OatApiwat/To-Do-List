import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idParam } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';

export const departmentsRouter = Router();
departmentsRouter.use(requireAuth());

const departmentSchema = z.object({
  name: z.string().trim().min(1, 'departmentNameRequired').max(100),
  code: z.string().trim().max(20).nullable().optional(),
  isActive: z.boolean().optional(),
});

departmentsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const departments = await prisma.department.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { pics: true } } },
    });
    res.json(departments.map(({ _count, ...d }) => ({ ...d, picCount: _count.pics })));
  }),
);

departmentsRouter.post(
  '/',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const body = parse(departmentSchema, req.body);
    if (await prisma.department.findUnique({ where: { name: body.name } })) {
      throw new HttpError(409, 'departmentExists');
    }
    res.status(201).json(await prisma.department.create({ data: body }));
  }),
);

departmentsRouter.patch(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const body = parse(departmentSchema.partial(), req.body);
    if (body.name) {
      const clash = await prisma.department.findUnique({ where: { name: body.name } });
      if (clash && clash.id !== id) throw new HttpError(409, 'departmentExists');
    }
    res.json(await prisma.department.update({ where: { id }, data: body }));
  }),
);

departmentsRouter.delete(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const used = await prisma.picDepartment.count({ where: { departmentId: id } });
    if (used > 0) throw new HttpError(409, 'departmentHasPics', { count: used });
    await prisma.department.delete({ where: { id } });
    res.status(204).end();
  }),
);
