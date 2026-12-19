import { t } from '../lib/i18n';
import { api } from './client';
import type { Role } from '../stores/authStore';
import type { Pic } from './types';

export type ProjectStatus = 'ACTIVE' | 'ON_HOLD' | 'DONE' | 'ARCHIVED';
export type TaskStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

export type UserBrief = { id: number; username: string; displayName: string | null; role: Role };
export const userName = (u: Pick<UserBrief, 'username' | 'displayName'>) => u.displayName || u.username;

export type ProjectSummary = {
  id: number;
  name: string;
  description: string | null;
  status: ProjectStatus;
  excludeWeekends: boolean;
  owner: UserBrief;
  /** Co-managers: manage the project like the owner, but cannot delete or hand it over. */
  managers: UserBrief[];
  assignees: Pic[];
  canManage: boolean;
  /** Owner or admin: may delete the project, transfer it and pick co-managers. */
  isOwner: boolean;
  progress: number;
  taskCount: number;
  doneCount: number;
  delayedCount: number;
  /** Leaf tasks that were cancelled (not delivered); left out of the other counts. */
  cancelledCount: number;
  planStart: string | null;
  planEnd: string | null;
  /** Planned % to date and actual %, weighted by working days (leaf tasks). */
  plannedProgress: number;
  actualProgress: number;
  /** NONE: nothing to rate (no open tasks, or the project is not active). */
  health: 'GREEN' | 'AMBER' | 'RED' | 'NONE';
  updatedAt: string;
};

export type ProjectDetail = Omit<ProjectSummary, 'progress' | 'taskCount' | 'doneCount' | 'delayedCount' | 'cancelledCount' | 'planStart' | 'planEnd' | 'plannedProgress' | 'actualProgress' | 'health'> & {
  /** When the plan baseline was saved; null = no baseline. */
  baselineAt: string | null;
};

export type PlanChange = {
  id: number;
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  reason: string | null;
  user: string | null;
  createdAt: string;
};

export type TaskAssignee = { id: number; name: string; userId: number | null; departments: { id: number; name: string }[] };

export type Task = {
  id: number;
  parentId: number | null;
  sortOrder: number;
  wbs: string;
  level: number;
  hasChildren: boolean;
  name: string;
  planStart: string;
  planEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  baselineStart: string | null;
  baselineEnd: string | null;
  /** Days the plan end moved since the baseline (+ later); null without a baseline. */
  slipDays: number | null;
  progress: number;
  /** Parents only: its own sub-tasks (direct children, not theirs) counted by status (delayed = open and past plan end). */
  subTasks: { total: number; done: number; doneLate: number; delayed: number; inProgress: number; notStarted: number; cancelled: number; cancelledDeeper: number } | null;
  /** Some work somewhere below this parent is cancelled. */
  cancelledBelow: boolean;
  status: TaskStatus;
  isDelayed: boolean;
  workingDays: number;
  remark: string | null;
  /** Files attached to the task. */
  attachmentCount: number;
  /** Set when the task (or a parent) was cancelled because it cannot be delivered. */
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: string | null;
  assignees: TaskAssignee[];
};

export type ProjectInput = {
  name: string;
  description: string | null;
  status: ProjectStatus;
  excludeWeekends: boolean;
  assigneeIds: number[];
  managerIds?: number[];
  ownerId?: number;
};

export type TaskInput = {
  parentId?: number | null;
  name?: string;
  planStart?: string;
  planEnd?: string;
  actualStart?: string | null;
  actualEnd?: string | null;
  progress?: number;
  assigneeIds?: number[];
  remark?: string | null;
  /** Why the plan dates changed (required once the project has a baseline). */
  reason?: string;
};

export const projectStatuses: ProjectStatus[] = ['ACTIVE', 'ON_HOLD', 'DONE', 'ARCHIVED'];

export const projectStatusLabel = (status: ProjectStatus) => t(`projectStatus.${status}` as const);

export const listProjects = () => api.get<ProjectSummary[]>('/projects').then((r) => r.data);
export const getProject = (id: number) => api.get<ProjectDetail>(`/projects/${id}`).then((r) => r.data);
/** Active users who can own or co-manage a project (PM and admin only). */
export const listProjectPeople = () => api.get<UserBrief[]>('/projects/people').then((r) => r.data);
export const createProject = (input: ProjectInput) => api.post<{ id: number }>('/projects', input).then((r) => r.data);
export const updateProject = (id: number, input: Partial<ProjectInput>) =>
  api.patch(`/projects/${id}`, input).then((r) => r.data);
export const deleteProject = (id: number) => api.delete(`/projects/${id}`);

export const listTasks = (projectId: number) => api.get<Task[]>(`/projects/${projectId}/tasks`).then((r) => r.data);
export const createTask = (projectId: number, input: TaskInput) =>
  api.post<Task[]>(`/projects/${projectId}/tasks`, input).then((r) => r.data);
export const updateTask = (id: number, input: TaskInput) => api.patch<Task[]>(`/tasks/${id}`, input).then((r) => r.data);
/** Puts a task at `index` (0-based) among its siblings. */
export const moveTask = (id: number, index: number) => api.post<Task[]>(`/tasks/${id}/move`, { index }).then((r) => r.data);
export type TaskAttachment = {
  id: number;
  fileName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedById: number | null;
  uploadedBy: { username: string; displayName: string | null } | null;
};
/** Largest file the server accepts (MAX_ATTACHMENT_MB on the server). */
export const MAX_ATTACHMENT_MB = 25;
export const listAttachments = (taskId: number) => api.get<TaskAttachment[]>(`/tasks/${taskId}/attachments`).then((r) => r.data);
// The file goes as the raw body (no multipart); name and type in headers.
export const uploadAttachment = (taskId: number, file: File) =>
  api
    .post<TaskAttachment[]>(`/tasks/${taskId}/attachments`, file, {
      headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), 'X-File-Type': file.type || 'application/octet-stream' },
    })
    .then((r) => r.data);
export const deleteAttachment = (id: number) => api.delete<TaskAttachment[]>(`/attachments/${id}`).then((r) => r.data);
/** Fetches the file with the login token and hands it to the browser as a download. */
export async function downloadAttachment(attachment: Pick<TaskAttachment, 'id' | 'fileName'>) {
  const { data } = await api.get<Blob>(`/attachments/${attachment.id}/download`, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = attachment.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const getPlanHistory = (id: number) => api.get<PlanChange[]>(`/tasks/${id}/plan-history`).then((r) => r.data);
export type TaskBaseline = {
  id: number;
  version: number;
  planStart: string;
  planEnd: string;
  label: string | null;
  note: string | null;
  savedAt: string;
  savedBy: string | null;
  deletedAt: string | null;
};
export const listTaskBaselines = (taskId: number) => api.get<TaskBaseline[]>(`/tasks/${taskId}/baselines`).then((r) => r.data);
export const createTaskBaseline = (taskId: number, input: { label?: string; note?: string } = {}) =>
  api.post<TaskBaseline>(`/tasks/${taskId}/baselines`, input).then((r) => r.data);
export const deleteTaskBaseline = (taskId: number, version: number) => api.delete(`/tasks/${taskId}/baselines/${version}`);
export const saveBaseline = (projectId: number, input: { label?: string; note?: string } = {}) =>
  api.post<{ baselineAt: string }>(`/projects/${projectId}/baseline`, input).then((r) => r.data);
export const clearBaseline = (projectId: number) => api.delete(`/projects/${projectId}/baseline`);
export const completeTask = (id: number) => api.post<Task[]>(`/tasks/${id}/complete`).then((r) => r.data);
export const cancelTask = (id: number, reason: string) => api.post<Task[]>(`/tasks/${id}/cancel`, { reason }).then((r) => r.data);
export const restoreTask = (id: number) => api.post<Task[]>(`/tasks/${id}/restore`).then((r) => r.data);
export const deleteTask = (id: number) => api.delete<Task[]>(`/tasks/${id}`).then((r) => r.data);

export type ProjectPlanChange = PlanChange & { taskId: number; taskName: string };
export const listProjectPlanChanges = (projectId: number) =>
  api.get<ProjectPlanChange[]>(`/projects/${projectId}/plan-changes`).then((r) => r.data);
