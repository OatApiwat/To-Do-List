import { useState } from 'react';
import { api } from '../../api/client';
import { listProjectPlanChanges, type ProjectDetail, type Task } from '../../api/projects';
import { inEnglish, t } from '../../lib/i18n';
import { alertError, toastSuccess } from '../../lib/notify';
import { useDetailsAutoClose } from '../../lib/useDetailsAutoClose';
import { useAuthStore } from '../../stores/authStore';

export function ExportMenu({ project, tasks }: { project: ProjectDetail; tasks: Task[] }) {
  const [busy, setBusy] = useState(false);
  const ref = useDetailsAutoClose();
  const user = useAuthStore((s) => s.user)!;

  async function run(job: () => Promise<void>) {
    if (ref.current) ref.current.open = false;
    setBusy(true);
    try {
      // Every export file is in English, whatever language the screen uses.
      await inEnglish(job);
      toastSuccess(t('toast.exported'));
    } catch (error) {
      // Downloads ask for a Blob, so a JSON error body arrives as a Blob too: read it back for the message.
      const response = (error as { response?: { data?: unknown } }).response;
      if (response?.data instanceof Blob) {
        try {
          response.data = JSON.parse(await response.data.text());
        } catch {
          // not JSON: keep the generic message
        }
      }
      alertError(error);
    } finally {
      setBusy(false);
    }
  }

  const exportExcel = () =>
    run(async () => {
      const { data } = await api.get<Blob>(`/projects/${project.id}/export/excel`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${project.name.replace(/[\\/:*?"<>|]+/g, '_')}.xlsx`;
      link.click();
      // Revoking right away can cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    });

  // pptxgenjs is large, so it is only loaded when someone exports.
  // One deck: overview, the milestone slides, the full Gantt and the cancelled work.
  const exportPowerPoint = () =>
    run(async () => {
      const { exportPptx } = await import('../../export/exportPptx');
      await exportPptx(project, tasks, `${project.name} - ${t('pptFileSuffix')}`);
    });

  // Executive deck: summary, S-curve, milestones, delays, plan changes, upcoming, decisions.
  const exportExecutive = () =>
    run(async () => {
      const [{ exportExecutivePptx }, changes] = await Promise.all([import('../../export/exportExecutivePptx'), listProjectPlanChanges(project.id)]);
      await exportExecutivePptx([{ project, tasks, changes }], {
        fileName: `${project.name} - ${t('exec.fileName')}`,
        preparedBy: user.displayName ?? user.username,
      });
    });

  return (
    <details ref={ref} className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
        {busy ? t('exporting') : t('export')} <span className="text-xs">▾</span>
      </summary>
      <div className="absolute right-0 z-40 mt-1 w-72 rounded-md border border-slate-200 bg-white p-1 text-sm shadow-lg">
        <button disabled={busy || tasks.length === 0} onClick={exportExecutive} className="block w-full rounded px-3 py-2 text-left font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">
          ★ {t('exec.button')}
        </button>
        <button disabled={busy} onClick={exportExcel} className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50">
          {t('exportExcel')}
        </button>
        <button disabled={busy || tasks.length === 0} onClick={exportPowerPoint} className="block w-full rounded px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50">
          {t('exportPptx')}
        </button>
      </div>
    </details>
  );
}
