import { api } from './client';
import type { TaskStatus } from './projects';

export type DailyBucket = 'OVERDUE' | 'DUE_TODAY' | 'ONGOING';

export type DailyTask = {
  id: number;
  name: string;
  parentName: string | null;
  project: { id: number; name: string };
  planStart: string;
  planEnd: string;
  progress: number;
  status: TaskStatus;
  bucket: DailyBucket;
};

/** A routine round due today or missed recently. */
export type DailyRoutine = { routineId: number; name: string; dueDate: string; bucket: 'OVERDUE' | 'DUE_TODAY' };

export const getDailyTasks = () =>
  api.get<{ today: string; hasPic: boolean; tasks: DailyTask[]; routines: DailyRoutine[] }>('/me/daily-tasks').then((r) => r.data);
