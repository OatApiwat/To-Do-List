import { t } from '../../lib/i18n';
import { useDetailsAutoClose } from '../../lib/useDetailsAutoClose';
import { compactHidden, ganttColumnKeys, useGanttStore, type GanttColumnKey } from '../../stores/ganttStore';

/** Dropdown with a checkbox per Gantt column, plus "show all" and "compact" presets. */
export function ColumnMenu({ autoHidden = [] }: { autoHidden?: GanttColumnKey[] }) {
  const ref = useDetailsAutoClose();
  const hidden = useGanttStore((s) => s.hiddenColumns);
  const toggleColumn = useGanttStore((s) => s.toggleColumn);
  const setHiddenColumns = useGanttStore((s) => s.setHiddenColumns);
  const resetColumnWidths = useGanttStore((s) => s.resetColumnWidths);
  const customWidths = useGanttStore((s) => Object.keys(s.columnWidths).length > 0);
  // Columns on screen right now: chosen ones minus those the screen is too narrow for.
  const shown = ganttColumnKeys.filter((key) => key === 'task' || (!hidden.includes(key) && !autoHidden.includes(key))).length;

  return (
    <details ref={ref} className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50">
        {t('columns')} <span className={`text-xs ${autoHidden.length ? 'text-amber-600' : 'text-slate-400'}`}>{shown}/{ganttColumnKeys.length}</span> <span className="text-xs">▾</span>
      </summary>
      <div className="absolute right-0 z-40 mt-1 w-64 whitespace-normal rounded-md border border-slate-200 bg-white p-2 text-sm shadow-lg">
        {ganttColumnKeys.map((key) => (
          <label
            key={key}
            className={`flex items-center gap-2 rounded px-2 py-1.5 ${key === 'task' ? 'text-slate-400' : 'cursor-pointer hover:bg-slate-50'}`}
          >
            <input type="checkbox" checked={key === 'task' || !hidden.includes(key)} disabled={key === 'task'} onChange={() => toggleColumn(key)} />
            {t(`col.${key}` as const)}
            {!hidden.includes(key) && autoHidden.includes(key) && (
              <span className="ml-auto text-[10px] text-amber-600" title={t('col.autoHiddenHint')}>{t('col.autoHidden')}</span>
            )}
          </label>
        ))}
        <div className="mt-1 flex gap-1 border-t border-slate-100 pt-2">
          <button className="flex-1 rounded px-2 py-1 text-xs text-blue-700 hover:bg-blue-50" onClick={() => setHiddenColumns([])}>
            {t('showAllColumns')}
          </button>
          <button className="flex-1 rounded px-2 py-1 text-xs text-blue-700 hover:bg-blue-50" onClick={() => setHiddenColumns(compactHidden)}>
            {t('compactTable')}
          </button>
        </div>
        {autoHidden.some((key) => !hidden.includes(key)) && (
          <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-800">{t('col.autoHiddenHint')}</p>
        )}
        <button
          className="mt-1 w-full rounded px-2 py-1 text-xs text-blue-700 hover:bg-blue-50 disabled:text-slate-300 disabled:hover:bg-transparent"
          disabled={!customWidths}
          onClick={resetColumnWidths}
        >
          {t('resetColumnWidths')}
        </button>
      </div>
    </details>
  );
}
