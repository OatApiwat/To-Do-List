import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/asyncHandler.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { getSettings, saveSettings } from '../services/settings.js';

export const settingsRouter = Router();

// Public: the sign-in page needs to know whether to offer "Create account".
settingsRouter.get(
  '/public',
  asyncHandler(async (_req, res) => {
    const { allowRegistration } = await getSettings();
    res.json({ allowRegistration });
  }),
);

settingsRouter.get(
  '/',
  requireAuth(),
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    res.json(await getSettings());
  }),
);

settingsRouter.patch(
  '/',
  requireAuth(),
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const body = parse(z.object({ allowRegistration: z.boolean().optional() }), req.body);
    res.json(await saveSettings(body));
  }),
);
