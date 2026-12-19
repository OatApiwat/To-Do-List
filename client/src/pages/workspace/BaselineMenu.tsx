import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { clearBaseline, saveBaseline, type ProjectDetail } from '../../api/projects';
import { formatDateTime } from '../../lib/format';
import { t } from '../../lib/i18n';
import { alertError, confirmAction, toastSuccess } from '../../lib/notify';
import { useDetailsAutoClose } from '../../lib/useDetailsAutoClose';

/**
 * Baseline = a saved copy of every task's plan. Once set, the Gantt shows how far each plan has
 * moved from it, and every later plan change asks for a reason.
 */
export function BaselineMenu({ project, readOnly = false }: { project: ProjectDetail; readOnly?: boolean }) {
  const queryClient = useQueryClient();
  const ref = useDetailsAutoClose();
  const [busy, setBusy] = useState(false);
  const has = !!project.baselineAt;

  if (!project.canManage || readOnly) {
    return has ? (
      <span className="rounded-full bg-violet-50 px-3 py-1 text-xs text-violet-700" title={t('baseline.hint')}>
        {t('baseline.savedAt', { date: formatDateTime(project.baselineAt!) })}
      </span>
    ) : null;
  }

  async function run(job: () => Promise<unknown>, done: string) {
    if (ref.current) ref.current.open = false;
    setBusy(true);
    try {
      await job();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project', project.id] }),
        queryClient.invalidateQueries({ queryKey: ['project', project.id, 'tasks'] }),
      ]);
      toastSuccess(done);
    } catch (error) {
      alertError(error);
    } finally {
      setBusy(false);
    }
  }

  const save = async () => {
    const ok = await confirmAction({ text: has ? t('baseline.confirmReplace') : t('baseline.confirmSave'), confirmText: t('baseline.save') });
    if (ok) run(() => saveBaseline(project.id), t('baseline.saved'));
  };
  const clear = async () => {
    const ok = await confirmAction({ text: t('baseline.confirmClear'), confirmText: t('baseline.clear'), danger: true });
    if (ok) run(() => clearBaseline(project.id), t('baseline.cleared'));
  };

  return (
    <details ref={ref} className="relative">
      <summary
        className={`flex cursor-pointer list-none items-center gap-1.5 rounded-md border px-4 py-2 text-sm font-medium ${
          has ? 'border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <span className={`h-2 w-2 rounded-full ${has ? 'bg-violet-500' : 'bg-slate-300'}`} />
        {busy ? t('loading') : t('baseline.button')} <span className="text-xs">▾</span>
      </summary>
      <div className="absolute right-0 z-40 mt-1 w-72 rounded-md border border-slate-200 bg-white p-2 text-sm shadow-lg">
        <p className="px-2 pb-2 text-xs text-slate-500">
          {has ? t('baseline.savedAt', { date: formatDateTime(project.baselineAt!) }) : t('baseline.none')}
        </p>
        <p className="px-2 pb-2 text-xs text-slate-400">{t('baseline.hint')}</p>
        <button disabled={busy} onClick={save} className="block w-full rounded px-2 py-2 text-left font-medium text-violet-700 hover:bg-violet-50">
          {has ? t('baseline.replace') : t('baseline.save')}
        </button>
        {has && (
          <button disabled={busy} onClick={clear} className="block w-full rounded px-2 py-2 text-left text-red-600 hover:bg-red-50">
            {t('baseline.clear')}
          </button>
        )}
      </div>
    </details>
  );
}
