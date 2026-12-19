import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { idParam, passwordSchema, usernameSchema } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';

export const usersRouter = Router();
usersRouter.use(requireAuth(), requireRole('ADMIN'));

const roleSchema = z.enum(['ADMIN', 'PM', 'USER', 'EXECUTIVE']);

const userSelect = {
  id: true,
  username: true,
  displayName: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  createdAt: true,
  pic: { select: { id: true, name: true } },
} as const;

usersRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ select: userSelect, orderBy: { username: 'asc' } });
    res.json(users);
  }),
);

usersRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        username: usernameSchema,
        displayName: z.string().trim().max(100).optional(),
        password: passwordSchema,
        role: roleSchema,
      }),
      req.body,
    );
    if (await prisma.user.findUnique({ where: { username: body.username } })) {
      throw new HttpError(409, 'usernameTaken');
    }
    const user = await prisma.user.create({
      data: {
        username: body.username,
        displayName: body.displayName || null,
        role: body.role,
        passwordHash: await bcrypt.hash(body.password, 10),
        mustChangePassword: true,
      },
      select: userSelect,
    });
    res.status(201).json(user);
  }),
);

usersRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const body = parse(
      z.object({
        displayName: z.string().trim().max(100).nullable().optional(),
        role: roleSchema.optional(),
        isActive: z.boolean().optional(),
        password: passwordSchema.optional(),
      }),
      req.body,
    );
    if (id === req.user!.id && ((body.role && body.role !== 'ADMIN') || body.isActive === false)) {
      throw new HttpError(400, 'cannotDemoteSelf');
    }
    // Resetting your own password here would end your session; use Change password instead.
    if (id === req.user!.id && body.password) throw new HttpError(400, 'useChangePasswordForSelf');
    // Only PMs and admins own projects: hand them over before taking that role away.
    if (body.role && body.role !== 'PM' && body.role !== 'ADMIN') {
      const owned = await prisma.project.count({ where: { ownerId: id } });
      if (owned > 0) throw new HttpError(409, 'ownerRoleNeeded', { count: owned });
    }
    const user = await prisma.user.update({
      where: { id },
      data: {
        displayName: body.displayName,
        role: body.role,
        isActive: body.isActive,
        ...(body.password && {
          passwordHash: await bcrypt.hash(body.password, 10),
          mustChangePassword: true,
        }),
      },
      select: userSelect,
    });
    res.json(user);
  }),
);

usersRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parse(idParam, req.params.id);
    if (id === req.user!.id) throw new HttpError(400, 'cannotDeleteSelf');
    const owned = await prisma.project.count({ where: { ownerId: id } });
    if (owned > 0) {
      throw new HttpError(409, 'userOwnsProjects', { count: owned });
    }
    await prisma.user.delete({ where: { id } });
    res.status(204).end();
  }),
);
