import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, signToken, toAuthUser } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { passwordSchema, usernameSchema } from '../lib/schemas.js';
import { parse } from '../middleware/validate.js';
import { getSettings } from '../services/settings.js';

export const authRouter = Router();

const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

const registerSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().max(100).optional(),
  password: passwordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { username, password } = parse(loginSchema, req.body);
    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new HttpError(401, 'invalidCredentials');
    }
    res.json({ token: signToken(user), user: toAuthUser(user) });
  }),
);

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    if (!(await getSettings()).allowRegistration) throw new HttpError(403, 'registrationClosed');
    const { username, displayName, password } = parse(registerSchema, req.body);
    const existing = await prisma.user.findUnique({ where: { username } });
    if (existing) throw new HttpError(409, 'usernameTaken');

    // Self-registered accounts always start as USER; an admin can promote them later.
    const user = await prisma.user.create({
      data: {
        username,
        displayName: displayName || null,
        passwordHash: await bcrypt.hash(password, 10),
        role: 'USER',
      },
    });
    res.status(201).json({ token: signToken(user), user: toAuthUser(user) });
  }),
);

authRouter.get('/me', requireAuth({ allowMustChangePassword: true }), (req, res) => {
  res.json({ user: req.user });
});

// Sign out on every device: all tokens issued so far stop working. This device gets a fresh one.
authRouter.post(
  '/logout-all',
  requireAuth({ allowMustChangePassword: true }),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.update({ where: { id: req.user!.id }, data: { sessionVersion: { increment: 1 } } });
    res.json({ token: signToken(user), user: toAuthUser(user) });
  }),
);

authRouter.post(
  '/change-password',
  requireAuth({ allowMustChangePassword: true }),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new HttpError(400, 'currentPasswordWrong');
    }
    if (currentPassword === newPassword) {
      throw new HttpError(400, 'passwordUnchanged');
    }
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10), mustChangePassword: false },
    });
    // Older tokens stop working; this session continues with a fresh one.
    res.json({ token: signToken(updated), user: toAuthUser(updated) });
  }),
);
