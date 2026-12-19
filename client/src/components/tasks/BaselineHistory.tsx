import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createTaskBaseline, deleteTaskBaseline, listTaskBaselines, type Task } from '../../api/projects';
import { formatDate, formatDateTime, formatSlip } from '../../lib/format';
import { t } from '../../lib/i18n';
import { alertError, confirmAction, toastSuccess } from '../../lib/notify';

/**
 * Baseline history for one task: list every snapshot, add a new one from the current plan,
 * or remove a version (the newest non-deleted one then becomes active again).
 */
export function BaselineHistory({ task, projectId, canManage }: { task: Task; projectId: number; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['task-baselines', task.id],
    queryFn: () => listTaskBaselines(task.id),
    enabled: canManage,
  });

  async function invalidate() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['task-baselines', task.id] }),
      queryClient.invalidateQueries({ queryKey: ['project', projectId] }),
      queryClient.invalidateQueries({ queryKey: ['project', projectId, 'tasks'] }),
    ]);
  }

  async function add() {
    setBusy(true);
    try {
      await createTaskBaseline(task.id, { label: label.trim() || undefined, note: note.trim() || undefined });
      setLabel('');
      setNote('');
      setAdding(false);
      await invalidate();
      toastSuccess(t('baseline.task.added'));
    } catch (e) {
      alertError(e);
    } finally {
      setBusy(false);
    }
  }

  async function remove(version: number) {
    const ok = await confirmAction({ text: t('baseline.task.confirmRemove', { version }), confirmText: t('baseline.task.remove'), danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteTaskBaseline(task.id, version);
      await invalidate();
      toastSuccess(t('baseline.task.removed'));
    } catch (e) {
      alertError(e);
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) {
    return task.baselineStart ? (
      <div className="rounded-md bg-violet-50 px-2 py-1.5 text-xs text-violet-800">
        {t('baseline.short', { from: formatDate(task.baselineStart), to: formatDate(task.baselineEnd) })}
      </div>
    ) : null;
  }

  return (
    <details className="group rounded-lg border border-violet-200 bg-violet-50/30" open={rows.length > 0 || adding}>
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-sm font-medium text-violet-800">
        <span>
          {t('baseline.task.title')} <span className="text-xs font-normal text-slate-400">({rows.length})</span>
        </span>
        <span className="text-xs text-slate-400 transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="space-y-2 border-t border-violet-200 px-3 py-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-600">
            {rows.length ? t('baseline.task.current') : t('baseline.task.none')}
            {task.baselineStart && (
              <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 tabular-nums text-violet-800">
                {formatDate(task.baselineStart)} – {formatDate(task.baselineEnd)} · {formatSlip(task.slipDays)}
              </span>
            )}
          </span>
          {!adding && (
            <button disabled={busy} onClick={() => setAdding(true)} className="rounded bg-violet-600 px-2 py-1 font-medium text-white hover:bg-violet-700 disabled:opacity-50">
              {t('baseline.task.add')}
            </button>
          )}
        </div>
        {adding && (
          <div className="space-y-2 rounded-md border border-violet-200 bg-white p-2">
            <label className="block">
              <span className="mb-0.5 block text-slate-600">{t('baseline.task.labelField')}</span>
              <input type="text" maxLength={100} value={label} placeholder={t('baseline.task.labelPlaceholder')} onChange={(e) => setLabel(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 text-xs outline-none focus:border-violet-500" />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-slate-600">{t('baseline.task.noteField')}</span>
              <input type="text" maxLength={500} value={note} placeholder={t('baseline.task.notePlaceholder')} onChange={(e) => setNote(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 text-xs outline-none focus:border-violet-500" />
            </label>
            <div className="flex justify-end gap-1">
              <button disabled={busy} onClick={() => { setAdding(false); setLabel(''); setNote(''); }} className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100">
                {t('cancel')}
              </button>
              <button disabled={busy} onClick={add} className="rounded bg-violet-600 px-2 py-1 font-medium text-white hover:bg-violet-700 disabled:opacity-50">
                {busy ? t('loading') : t('baseline.task.add')}
              </button>
            </div>
          </div>
        )}
        {isLoading && <p className="text-slate-400">{t('loading')}</p>}
        {!isLoading && rows.length === 0 && !adding && <p className="text-slate-400">{t('baseline.task.empty')}</p>}
        {rows.length > 0 && (
          <ol className="space-y-1">
            {rows.map((r, i) => (
              <li key={r.id} className={`flex items-start justify-between gap-2 rounded px-2 py-1.5 ${i === 0 ? 'bg-white' : 'bg-white/50'}`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-violet-100 px-1.5 py-0.5 font-semibold text-violet-800">v{r.version}</span>
                    {i === 0 && <span className="text-[10px] uppercase tracking-wide text-violet-500">{t('baseline.task.active')}</span>}
                    {r.label && <span className="truncate text-slate-700">{r.label}</span>}
                  </div>
                  <div className="mt-0.5 tabular-nums text-slate-700">{formatDate(r.planStart)} – {formatDate(r.planEnd)}</div>
                  {r.note && <div className="mt-0.5 text-slate-500">{r.note}</div>}
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {formatDateTime(r.savedAt)}
                    {r.savedBy && ` · ${t('history.by', { user: r.savedBy })}`}
                  </div>
                </div>
                <button disabled={busy || rows.length === 1} onClick={() => remove(r.version)} className="rounded px-1.5 py-0.5 text-red-600 hover:bg-red-50 disabled:opacity-30" title={t('baseline.task.remove')}>✕</button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </details>
  );
}
