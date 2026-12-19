import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { deleteRoutine, listRoutines, type Routine } from '../../api/routines';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { SkeletonRows } from '../../components/ui/Skeleton';
import { Badge, LinkButton } from '../../components/ui/Table';
import { todayStr } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { t } from '../../lib/i18n';
import { alertError, confirmAction, toastSuccess } from '../../lib/notify';
import { scheduleText } from '../../lib/routineText';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../stores/authStore';
import { occurrenceStyle } from './occurrenceStyle';
import { RoutineFormModal } from './RoutineFormModal';
import { RoutineHistoryModal } from './RoutineHistoryModal';

/** Recurring work that is not part of a project (reports, checks, meetings…). */
export function RoutinesPage() {
  const user = useAuthStore((s) => s.user)!;
  const queryClient = useQueryClient();
  const routines = useQuery({ queryKey: ['routines'], queryFn: listRoutines });
  const [form, setForm] = useState<{ routine?: Routine } | null>(null);
  const [historyId, setHistoryId] = useState<number | null>(null);
  const history = routines.data?.find((r) => r.id === historyId) ?? null;
  const today = todayStr();

  async function remove(routine: Routine) {
    if (!(await confirmAction({ text: t('routine.confirmDelete', { name: routine.name }), confirmText: t('delete'), danger: true }))) return;
    try {
      await deleteRoutine(routine.id);
      queryClient.invalidateQueries({ queryKey: ['routines'] });
      queryClient.invalidateQueries({ queryKey: ['daily-tasks'] });
      toastSuccess(t('toast.deleted'));
    } catch (e) {
      alertError(e);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('routine.title')}</h1>
          <p className="text-sm text-slate-500">{t('routine.subtitle')}</p>
        </div>
        {user.role !== 'EXECUTIVE' && (
          <Button onClick={() => setForm({})}>
            <span className="flex items-center gap-1.5"><Icon name="plus" className="h-4 w-4" /> {t('routine.new')}</span>
          </Button>
        )}
      </div>

      {routines.isLoading && <SkeletonRows rows={4} />}
      {routines.data?.length === 0 && <EmptyState title={t('routine.empty')} hint={t(user.role === 'EXECUTIVE' ? 'routine.emptyHintReadOnly' : 'routine.emptyHint')} />}

      <div className="stagger grid grid-cols-1 gap-3 xl:grid-cols-2">
        {routines.data?.map((r) => (
          <div key={r.id} className={`card-hover rounded-xl border border-slate-200 bg-white p-4 ${r.isActive ? '' : 'opacity-60'}`}>
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-500 text-white">
                <Icon name="repeat" className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button className="text-left font-semibold text-slate-800 hover:text-indigo-700" onClick={() => setHistoryId(r.id)}>{r.name}</button>
                  {!r.isActive && <Badge>{t('routine.paused')}</Badge>}
                </div>
                <div className="text-sm text-slate-600">{scheduleText(r)}</div>
                {r.description && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{r.description}</p>}
                <div className="mt-1 text-xs text-slate-500">
                  {t('routine.assignees')}: {r.assignees.map((a) => a.name).join(', ') || r.owner.displayName || r.owner.username}
                </div>
              </div>
              <div className="shrink-0 text-right text-xs">
                <div className="text-slate-500">{t('routine.next')}</div>
                <div className={`font-semibold ${r.nextDue === today ? 'text-sky-700' : 'text-slate-800'}`}>
                  {r.nextDue ? (r.nextDue === today ? t('routine.today') : formatDate(r.nextDue)) : '-'}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-3">
                <div className="flex gap-1" title={t('routine.recentHint')}>
                  {r.recent.length === 0 && <span className="text-xs text-slate-400">{t('routine.noRoundsYet')}</span>}
                  {r.recent.map((o) => (
                    <span key={o.dueDate} className={`h-2.5 w-2.5 rounded-full ${occurrenceStyle[o.status].dot}`} title={`${formatDate(o.dueDate)} · ${t(`routine.status.${o.status}` as const)}`} />
                  ))}
                </div>
                <span className="text-xs text-slate-500">
                  {t('routine.stats', { onTime: r.stats.onTime, late: r.stats.late, missed: r.stats.missed })}
                </span>
              </div>
              <div className="flex gap-1">
                <LinkButton onClick={() => setHistoryId(r.id)}>{t('routine.history')}</LinkButton>
                {r.canEdit && <LinkButton onClick={() => setForm({ routine: r })}>{t('edit')}</LinkButton>}
                {r.canEdit && <LinkButton danger onClick={() => remove(r)}>{t('delete')}</LinkButton>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <RoutineFormModal open={!!form} routine={form?.routine} onClose={() => setForm(null)} />
      <RoutineHistoryModal routine={history} onClose={() => setHistoryId(null)} />
    </div>
  );
}
