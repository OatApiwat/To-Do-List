import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../db.js';
import { idParam } from '../lib/schemas.js';
import { asyncHandler } from '../middleware/asyncHandler.js';
import type { AuthUser } from '../middleware/auth.js';
import { blockReadOnly, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';
import { parse } from '../middleware/validate.js';
import { assertProjectOpen, getProjectForUser } from '../services/access.js';

/** Largest file people may attach to a task. */
export const MAX_ATTACHMENT_MB = 25;

const attachmentSelect = {
  id: true,
  fileName: true,
  mimeType: true,
  size: true,
  createdAt: true,
  uploadedById: true,
  uploadedBy: { select: { username: true, displayName: true } },
} as const;

async function loadTaskAccess(user: AuthUser, taskId: number) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    select: { id: true, projectId: true, assignees: { select: { pic: { select: { userId: true } } } } },
  });
  if (!task) throw new HttpError(404, 'taskNotFound');
  const { project, canManage } = await getProjectForUser(user, task.projectId, 'taskNotFound');
  // Like the remark: project managers, and the people the task is assigned to.
  const canAttach = canManage || task.assignees.some((a) => a.pic.userId === user.id);
  return { task, project, canManage, canAttach };
}

const listAttachments = (taskId: number) =>
  prisma.taskAttachment.findMany({ where: { taskId }, select: attachmentSelect, orderBy: { createdAt: 'asc' } });

/** /api/tasks/:id/attachments: list and upload. */
export const taskAttachmentsRouter = Router({ mergeParams: true });
taskAttachmentsRouter.use(requireAuth(), blockReadOnly);

taskAttachmentsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { task } = await loadTaskAccess(req.user!, parse(idParam, (req.params as { id: string }).id));
    res.json(await listAttachments(task.id));
  }),
);

// The file is the request body as it is (no multipart, sent as application/octet-stream so the JSON parser
// leaves it alone), its name and type in the X-File-Name / X-File-Type headers (URI-encoded).
taskAttachmentsRouter.post(
  '/',
  express.raw({ type: () => true, limit: `${MAX_ATTACHMENT_MB}mb` }),
  asyncHandler(async (req, res) => {
    const { task, project, canAttach } = await loadTaskAccess(req.user!, parse(idParam, (req.params as { id: string }).id));
    assertProjectOpen(project);
    if (!canAttach) throw new HttpError(403, 'progressOnlyOwnTasks');
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'attachmentEmpty');
    let fileName = '';
    try {
      fileName = decodeURIComponent(String(req.header('x-file-name') ?? ''));
    } catch {
      // keep empty: rejected below
    }
    // Only the base name, without characters Windows does not allow in file names.
    fileName = path.basename(fileName.replace(/\\/g, '/')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().slice(0, 255);
    if (!fileName) throw new HttpError(400, 'attachmentNameRequired');

    const storedName = `${task.id}-${randomBytes(16).toString('hex')}${path.extname(fileName).slice(0, 20)}`;
    await mkdir(env.uploadDir, { recursive: true });
    await writeFile(path.join(env.uploadDir, storedName), body);
    await prisma.taskAttachment.create({
      data: {
        taskId: task.id,
        fileName,
        storedName,
        mimeType: (/^[\w.+-]+\/[\w.+-]+$/.test(req.header('x-file-type') ?? '') ? req.header('x-file-type')! : 'application/octet-stream').slice(0, 150),
        size: body.length,
        uploadedById: req.user!.id,
      },
    });
    res.status(201).json(await listAttachments(task.id));
  }),
);

/** /api/attachments/:id: download and delete. */
export const attachmentsRouter = Router();
attachmentsRouter.use(requireAuth(), blockReadOnly);

async function loadAttachment(user: AuthUser, id: number) {
  const attachment = await prisma.taskAttachment.findUnique({ where: { id } });
  if (!attachment) throw new HttpError(404, 'attachmentNotFound');
  return { attachment, ...(await loadTaskAccess(user, attachment.taskId)) };
}

attachmentsRouter.get(
  '/:id/download',
  asyncHandler(async (req, res) => {
    const { attachment } = await loadAttachment(req.user!, parse(idParam, req.params.id));
    const file = path.join(env.uploadDir, attachment.storedName);
    const ascii = attachment.fileName.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, "'");
    res.setHeader('Content-Type', attachment.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const stream = createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) res.status(404).json({ error: 'File not found', code: 'attachmentNotFound' });
      else res.end();
    });
    stream.pipe(res);
  }),
);

attachmentsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { attachment, project, canManage } = await loadAttachment(req.user!, parse(idParam, req.params.id));
    assertProjectOpen(project);
    // Managers may remove any file; others only the files they attached.
    if (!canManage && attachment.uploadedById !== req.user!.id) throw new HttpError(403, 'attachmentNotYours');
    await prisma.taskAttachment.delete({ where: { id: attachment.id } });
    await rm(path.join(env.uploadDir, attachment.storedName), { force: true });
    res.json(await listAttachments(attachment.taskId));
  }),
);

/**
 * Removes files in the uploads folder that no task refers to any more (their task or project was
 * deleted, or a backup without them was restored). Runs at start-up and after deletions.
 */
export async function sweepOrphanFiles() {
  let names: string[];
  try {
    names = await readdir(env.uploadDir);
  } catch {
    return;
  }
  if (!names.length) return;
  const kept = new Set((await prisma.taskAttachment.findMany({ select: { storedName: true } })).map((a) => a.storedName));
  // Files written in the last few minutes may belong to an upload that is still being saved.
  const recent = Date.now() - 10 * 60_000;
  for (const name of names) {
    if (kept.has(name)) continue;
    const file = path.join(env.uploadDir, name);
    const info = await stat(file).catch(() => null);
    if (info?.isFile() && info.mtimeMs < recent) await rm(file, { force: true });
  }
}
