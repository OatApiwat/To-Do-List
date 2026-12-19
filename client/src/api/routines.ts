import { api } from './client';

export type RoutineFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type OccurrenceStatus = 'DONE' | 'DONE_LATE' | 'MISSED' | 'DUE_TODAY' | 'UPCOMING';

export type RoutineRule = {
  frequency: RoutineFrequency;
  interval: number;
  /** WEEKLY: 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  /** MONTHLY: 1-31, or 0 for the last day. */
  monthDay: number | null;
  workdaysOnly: boolean;
  startDate: string;
  endDate: string | null;
};

export type Occurrence = {
  dueDate: string;
  status: OccurrenceStatus;
  completedAt: string | null;
  completedBy: string | null;
  note: string | null;
};

export type Routine = RoutineRule & {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
  owner: { id: number; username: string; displayName: string | null };
  assignees: { id: number; name: string }[];
  canEdit: boolean;
  canComplete: boolean;
  nextDue: string | null;
  recent: Occurrence[];
  stats: { onTime: number; late: number; missed: number };
};

export type RoutineInput = RoutineRule & { name: string; description: string | null; isActive: boolean; assigneeIds: number[] };

export const listRoutines = () => api.get<Routine[]>('/routines').then((r) => r.data);
export const createRoutine = (input: RoutineInput) => api.post<{ id: number }>('/routines', input).then((r) => r.data);
export const updateRoutine = (id: number, input: RoutineInput) => api.patch<{ id: number }>(`/routines/${id}`, input).then((r) => r.data);
export const deleteRoutine = (id: number) => api.delete(`/routines/${id}`);
export const previewRoutine = (rule: RoutineRule) => api.post<string[]>('/routines/preview', rule).then((r) => r.data);
export const listOccurrences = (id: number) => api.get<Occurrence[]>(`/routines/${id}/occurrences`).then((r) => r.data);
export const completeOccurrence = (id: number, date: string, note?: string | null) =>
  api.put(`/routines/${id}/completions/${date}`, { note: note ?? null });
export const undoOccurrence = (id: number, date: string) => api.delete(`/routines/${id}/completions/${date}`);
