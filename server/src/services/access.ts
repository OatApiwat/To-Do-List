import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import type { AuthUser } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';

/** Roles that see every project (Executive only reads). */
const seesAll = (user: AuthUser) => user.role === 'ADMIN' || user.role === 'EXECUTIVE';

/** Projects a user takes part in: owns or co-manages it, is a project assignee, or is assigned to one of its tasks. */
export function visibleProjectsWhere(user: AuthUser): Prisma.ProjectWhereInput {
  if (seesAll(user)) return {};
  return {
    OR: [
      { ownerId: user.id },
      { managers: { some: { userId: user.id } } },
      { assignees: { some: { pic: { userId: user.id } } } },
      { tasks: { some: { assignees: { some: { pic: { userId: user.id } } } } } },
    ],
  };
}

type ProjectAccessInfo = { ownerId: number; managers?: { userId: number }[] };

/** Admin, the owner (PM), or a co-manager. Executives never manage. */
export function canManageProject(user: AuthUser, project: ProjectAccessInfo): boolean {
  if (user.role === 'ADMIN') return true;
  if (user.role === 'EXECUTIVE') return false;
  if (user.role === 'PM' && project.ownerId === user.id) return true;
  return !!project.managers?.some((m) => m.userId === user.id);
}

/** Transferring ownership or deleting the project: admin or the owner only. */
export function isOwnerOrAdmin(user: AuthUser, project: { ownerId: number }): boolean {
  return user.role === 'ADMIN' || (user.role !== 'EXECUTIVE' && project.ownerId === user.id);
}

/**
 * The project if the user may see it. `notFound` is the error for a hidden project; task routes pass
 * 'taskNotFound' so a task in someone else's project looks the same as one that does not exist.
 */
export async function getProjectForUser(user: AuthUser, projectId: number, notFound: 'projectNotFound' | 'taskNotFound' = 'projectNotFound') {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...visibleProjectsWhere(user) },
    include: { managers: { select: { userId: true } } },
  });
  if (!project) throw new HttpError(404, notFound);
  return { project, canManage: canManageProject(user, project) };
}

export async function requireManage(user: AuthUser, projectId: number, notFound: 'projectNotFound' | 'taskNotFound' = 'projectNotFound') {
  const access = await getProjectForUser(user, projectId, notFound);
  if (!access.canManage) throw new HttpError(403, 'ownerOnly');
  return access;
}

/** Done and archived projects are closed: their plan is kept as it was. Re-open the project to change it. */
export const isProjectLocked = (project: { status: string }) => project.status === 'DONE' || project.status === 'ARCHIVED';

export function assertProjectOpen(project: { status: string }) {
  if (isProjectLocked(project)) throw new HttpError(400, 'projectLocked');
}

/** Executives may look but never change anything. */
export function assertCanWrite(user: AuthUser) {
  if (user.role === 'EXECUTIVE') throw new HttpError(403, 'readOnlyRole');
}
