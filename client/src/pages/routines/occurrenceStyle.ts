import type { OccurrenceStatus } from '../../api/routines';

/** Colours per round status, shared by the list dots, history and Daily Task. */
export const occurrenceStyle: Record<OccurrenceStatus, { dot: string; badge: string }> = {
  DONE: { dot: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-800' },
  DONE_LATE: { dot: 'bg-amber-400', badge: 'bg-amber-100 text-amber-800' },
  MISSED: { dot: 'bg-rose-500', badge: 'bg-rose-100 text-rose-700' },
  DUE_TODAY: { dot: 'bg-sky-500 ring-2 ring-sky-200', badge: 'bg-sky-100 text-sky-800' },
  UPCOMING: { dot: 'bg-slate-200', badge: 'bg-slate-100 text-slate-600' },
};
