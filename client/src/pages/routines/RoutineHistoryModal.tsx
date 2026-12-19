import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { completeOccurrence, listOccurrences, undoOccurrence, type Routine } from '../../api/routines';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { formatDate, formatDateTime } from '../../lib/format';
import { t } from '../../lib/i18n';
import { alertError, toastSuccess } from '../../lib/notify';
import { scheduleText } from '../../lib/routineText';
import { occurrenceStyle } from './occurrenceStyle';

/** Every round from 60 days ago to 30 days ahead, newest first, with tick / undo. */
export function RoutineHistoryModal({ routine, onClose }: { routine: Routine | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['routine', routine?.id, 'occurrences'], queryFn: () => listOccurrences(routine!.id), enabled: !!routine });
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(date: string, done: boolean) {
    if (!routine) return;
    setBusy(date);
    try {
      await (done ? undoOccurrence(routine.id, date) : completeOccurrence(routine.id, date));
      await Promise.all(['routines', 'routine', 'daily-tasks'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      if (!done) toastSuccess(t('routine.toastDone'));
    } catch (e) {
      alertError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal open={!!routine} title={routine?.name ?? ''} onClose={onClose} width="max-w-2xl" footer={<Button variant="secondary" onClick={onClose}>{t('close')}</Button>}>
      {routine && <p className="-mt-2 text-sm text-slate-500">{scheduleText(routine)}</p>}
      {query.isLoading && <SkeletonRows rows={5} />}
      {query.data && query.data.length === 0 && <p className="text-sm text-slate-500">{t('routine.noRounds')}</p>}
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
        {query.data?.map((o) => {
          const done = o.status === 'DONE' || o.status === 'DONE_LATE';
          return (
            <li key={o.dueDate} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <span className="w-24 font-medium text-slate-700">{formatDate(o.dueDate)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${occurrenceStyle[o.status].badge}`}>{t(`routine.status.${o.status}` as const)}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
                {done && o.completedAt && t('routine.doneBy', { name: o.completedBy ?? '-', at: formatDateTime(o.completedAt) })}
              </span>
              {routine?.canComplete && o.status !== 'UPCOMING' && (
                <button
                  disabled={busy === o.dueDate}
                  onClick={() => toggle(o.dueDate, done)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${done ? 'text-slate-500 hover:bg-slate-100' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}
                >
                  {done ? t('routine.undo') : t('routine.markDone')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
