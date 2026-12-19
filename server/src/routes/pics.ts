import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idParam } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';

export const picsRouter = Router();
picsRouter.use(requireAuth());

export const picInclude = {
  departments: { include: { department: { select: { id: true, name: true } } } },
  user: { select: { id: true, username: true } },
} satisfies Prisma.PicInclude;

type PicWithRelations = Prisma.PicGetPayload<{ include: typeof picInclude }>;

/** Email addresses are contact details: only admins and PMs see them. */
export const seesPicEmail = (user: { role: string }) => user.role === 'ADMIN' || user.role === 'PM';

export function serializePic(pic: PicWithRelations, showEmail = true) {
  return {
    id: pic.id,
    name: pic.name,
    email: showEmail ? pic.email : null,
    isActive: pic.isActive,
    user: pic.user,
    departments: pic.departments.map((d) => d.department),
  };
}

const picSchema = z.object({
  name: z.string().trim().min(1, 'nameRequired').max(100),
  email: z.string().trim().email('invalidEmail').max(150).nullable().optional().or(z.literal('')),
  userId: z.number().int().positive().nullable().optional(),
  departmentIds: z.array(z.number().int().positive()).optional(),
  isActive: z.boolean().optional(),
});

async function assertUserFree(userId: number | null | undefined, picId?: number) {
  if (!userId) return;
  const linked = await prisma.pic.findUnique({ where: { userId } });
  if (linked && linked.id !== picId) {
    throw new HttpError(409, 'userAlreadyLinked', { name: linked.name });
  }
}

picsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const pics = await prisma.pic.findMany({ include: picInclude, orderBy: { name: 'asc' } });
    const showEmail = seesPicEmail(req.user!);
    res.json(pics.map((pic) => serializePic(pic, showEmail)));
  }),
);

picsRouter.post(
  '/',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const { departmentIds = [], email, ...body } = parse(picSchema, req.body);
    await assertUserFree(body.userId);
    const pic = await prisma.pic.create({
      data: {
        ...body,
        email: email || null,
        departments: { create: departmentIds.map((departmentId) => ({ departmentId })) },
      },
      include: picInclude,
    });
    res.status(201).json(serializePic(pic));
  }),
);

picsRouter.patch(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const { departmentIds, email, ...body } = parse(picSchema.partial(), req.body);
    await assertUserFree(body.userId, id);
    const pic = await prisma.pic.update({
      where: { id },
      data: {
        ...body,
        ...(email !== undefined && { email: email || null }),
        ...(departmentIds && {
          departments: {
            deleteMany: {},
            create: departmentIds.map((departmentId) => ({ departmentId })),
          },
        }),
      },
      include: picInclude,
    });
    res.json(serializePic(pic));
  }),
);

picsRouter.delete(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const [projects, tasks] = await Promise.all([
      prisma.projectAssignee.count({ where: { picId: id } }),
      prisma.taskAssignee.count({ where: { picId: id } }),
    ]);
    if (projects + tasks > 0) {
      throw new HttpError(409, 'picInUse');
    }
    await prisma.pic.delete({ where: { id } });
    res.status(204).end();
  }),
);
