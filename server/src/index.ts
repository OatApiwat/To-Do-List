import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db.js';
import { sweepOrphanFiles } from './routes/attachments.js';
import { resyncAllProjects, startDueWork } from './services/taskService.js';

const server = app.listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
  // Re-derive parent tasks once at start-up so data saved by an older version follows the current roll-up rules.
  resyncAllProjects()
    .then(() => startDueWork())
    .catch((e) => console.error('Roll-up resync failed', e));
  sweepOrphanFiles().catch((e) => console.error('Removing unused attached files failed', e));
});

// PM2 restart/reload and Ctrl+C: finish open requests and close the database pool first.
let closing = false;
function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, shutting down…`);
  server.close(() => {
    prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
// PM2 on Windows sends a 'shutdown' message instead of a signal.
process.on('message', (msg) => msg === 'shutdown' && shutdown('shutdown'));
