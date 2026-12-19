import { t } from '../../lib/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon';
import { DateInput } from '../../components/ui/DateInput';
import type { Department, Pic } from '../../api/types';
import { statusLabel, statusMeta, type DisplayStatus } from '../../lib/taskStatus';
import { isFilterActive } from '../../lib/taskTree';
import { useDetailsAutoClose } from '../../lib/useDetailsAutoClose';
import { emptyFilter, type TaskFilter } from '../../stores/ganttStore';

type Props = { filter: TaskFilter; onChange: (f: TaskFilter) => void; pics: Pic[]; departments: Department[] };

export function FilterBar({ filter, onChange, pics, departments }: Props) {
  const toggle = <K extends 'picIds' | 'departmentIds' | 'statuses'>(key: K, value: TaskFilter[K][number]) => {
    const list = filter[key] as (typeof value)[];
    onChange({ ...filter, [key]: list.includes(value) ? list.filter((v) => v !== value) : [...list, value] });
  };

  // Typing updates the search after a short pause so 500+ rows don't re-filter on every key.
  const [text, setText] = useState(filter.text ?? '');
  useEffect(() => setText(filter.text ?? ''), [filter.text]);
  // The timer reads the newest filter, so a PIC/status change made during the pause is kept.
  const latest = useRef({ filter, onChange });
  latest.current = { filter, onChange };
  useEffect(() => {
    if (text === (filter.text ?? '')) return;
    const timer = setTimeout(() => latest.current.onChange({ ...latest.current.filter, text }), 200);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label className="relative">
        <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setText('')}
          placeholder={t('searchTasks')}
          aria-label={t('searchTasks')}
          className="w-64 rounded-md border border-slate-300 bg-white py-1 pl-8 pr-2 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />
      </label>
      <span className="font-medium text-slate-600">{t('filter')}</span>
      <Dropdown label={t('col.pic')} count={filter.picIds.length}>
        {pics.map((p) => (
          <Check key={p.id} checked={filter.picIds.includes(p.id)} onChange={() => toggle('picIds', p.id)}>
            {p.name}
          </Check>
        ))}
      </Dropdown>
      <Dropdown label={t('department')} count={filter.departmentIds.length}>
        {departments.map((d) => (
          <Check key={d.id} checked={filter.departmentIds.includes(d.id)} onChange={() => toggle('departmentIds', d.id)}>
            {d.name}
          </Check>
        ))}
      </Dropdown>
      <Dropdown label={t('status')} count={filter.statuses.length}>
        {(Object.keys(statusMeta) as DisplayStatus[]).map((s) => (
          <Check key={s} checked={filter.statuses.includes(s)} onChange={() => toggle('statuses', s)}>
            <span className={`mr-1 inline-block h-2.5 w-2.5 rounded-sm ${statusMeta[s].bar}`} />
            {statusLabel(s)}
          </Check>
        ))}
      </Dropdown>
      <label className="flex items-center gap-1 text-slate-600">
        {t('dateRange')}
        <DateInput compact value={filter.from} onChange={(from) => onChange({ ...filter, from })} />
        -
        <DateInput compact value={filter.to} min={filter.from || undefined} onChange={(to) => onChange({ ...filter, to })} />
      </label>
      {isFilterActive(filter) && (
        <button className="text-xs font-medium text-blue-600 hover:underline" onClick={() => { setText(''); onChange(emptyFilter); }}>
          {t('clearFilter')}
        </button>
      )}
    </div>
  );
}

function Dropdown({ label, count, children }: { label: string; count: number; children: ReactNode }) {
  const ref = useDetailsAutoClose();
  return (
    <details ref={ref} className="relative">
      <summary
        className={`flex cursor-pointer list-none items-center gap-1 rounded-md border px-3 py-1 ${
          count ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-300 bg-white text-slate-700'
        }`}
      >
        {label}
        {count > 0 && <span className="rounded-full bg-blue-600 px-1.5 text-xs text-white">{count}</span>}
        <span className="text-xs">▾</span>
      </summary>
      <div className="absolute left-0 z-40 mt-1 max-h-72 min-w-48 overflow-y-auto rounded-md border border-slate-200 bg-white p-1 shadow-lg">
        {children}
      </div>
    </details>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded px-2 py-1 hover:bg-slate-50">
      <input type="checkbox" checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}
