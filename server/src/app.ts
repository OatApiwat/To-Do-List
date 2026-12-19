import cors from 'cors';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { env } from './config/env.js';
import { requestLang, translate } from './lib/i18n.js';
import { errorHandler } from './middleware/errorHandler.js';
import { attachmentsRouter, taskAttachmentsRouter } from './routes/attachments.js';
import { authRouter } from './routes/auth.js';
import { departmentsRouter } from './routes/departments.js';
import { healthRouter } from './routes/health.js';
import { holidaysRouter } from './routes/holidays.js';
import { meRouter } from './routes/me.js';
import { picsRouter } from './routes/pics.js';
import { projectsRouter } from './routes/projects.js';
import { projectTasksRouter, tasksRouter } from './routes/tasks.js';
import { routinesRouter } from './routes/routines.js';
import { settingsRouter } from './routes/settings.js';
import { usersRouter } from './routes/users.js';

export const app = express();

app.use(cors({ origin: env.clientOrigin }));
app.use(express.json());

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/departments', departmentsRouter);
app.use('/api/pics', picsRouter);
app.use('/api/holidays', holidaysRouter);
app.use('/api/projects/:id/tasks', projectTasksRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/tasks/:id/attachments', taskAttachmentsRouter);
app.use('/api/tasks', tasksRouter);
app.use('/api/attachments', attachmentsRouter);
app.use('/api/me', meRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/routines', routinesRouter);

app.use('/api', (req, res) => {
  res.status(404).json({ error: translate('apiNotFound', requestLang(req)) });
});

// Production: serve the built client (client/dist) from the same port, with SPA fallback to index.html.
const clientDist = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (existsSync(clientDist)) {
  app.use(express.static(clientDist, { index: false, maxAge: '7d', setHeaders: (res, file) => file.endsWith('.html') && res.setHeader('Cache-Control', 'no-cache') }));
  // A file from an older build that is gone now is a 404, not the page: the client then knows to reload.
  app.get(/^\/assets\//, (_req, res) => res.status(404).end());
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile('index.html', { root: clientDist, headers: { 'Cache-Control': 'no-cache' } }));
}

app.use(errorHandler);
