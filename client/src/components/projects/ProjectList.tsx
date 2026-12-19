import { useState } from 'react';
import { Link } from 'react-router-dom';
import { projectStatusLabel, projectStatuses, type ProjectStatus, type ProjectSummary } from '../../api/projects';
import { formatDate } from '../../lib/format';
import { t } from '../../lib/i18n';
import { Badge } from '../ui/Table';
import { EmptyState } from '../ui/EmptyState';
import { HealthBadge, healthStyle, healthTitle, ProgressRing } from '../ui/Health';
import { SkeletonRows } from '../ui/Skeleton';

type View = 'list' | 'kanban' | 'grid';
const views: View[] = ['list', 'kanban', 'grid'];
const VIEW_KEY = 'projectView';

function readView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    if (views.includes(v as View)) return v as View;
  } catch {
    // storage unavailable: fall through to the default
  }
  // Phones get cards by default; the table needs more width than a phone has.
  return typeof window !== 'undefined' && window.innerWidth < 640 ? 'grid' : 'list';
}

/** Badge colour per project status, the same on every page. */
export const statusTone: Record<ProjectStatus, 'blue' | 'amber' | 'green' | 'slate'> = {
  ACTIVE: 'blue',
  ON_HOLD: 'amber',
  DONE: 'green',
  ARCHIVED: 'slate',
};

export function ProjectList({ projects, loading }: { projects: ProjectSummary[]; loading: boolean }) {
  const [view, setView] = useState<View>(readView);
  const [query, setQuery] = useState('');

  function changeView(v: View) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // storage unavailable: the choice just won't be remembered
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = q ? projects.filter((p) => p.name.toLowerCase().includes(q) || p.description?.toLowerCase().includes(q)) : projects;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          className="w-64 rounded-md border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
          placeholder={t('searchProjects')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex overflow-hidden rounded-md border border-slate-300 text-sm">
          {views.map((v) => (
            <button key={v} onClick={() => changeView(v)} className={`px-3 py-1 ${view === v ? 'bg-indigo-600 text-white' : 'bg-white hover:bg-slate-50'}`}>
              {t(`view.${v}` as const)}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <SkeletonRows rows={4} />
        </div>
      )}
      {!loading && filtered.length === 0 && <EmptyState title={t('noProjects')} hint={q ? t('empty.searchHint') : t('empty.projectsHint')} />}

      {filtered.length > 0 && view === 'list' && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">{t('projectName')}</th>
                <th className="px-4 py-2">{t('status')}</th>
                <th className="px-4 py-2">{t('dash.health')}</th>
                <th className="px-4 py-2">{t('owner')}</th>
                <th className="px-4 py-2">{t('planPeriod')}</th>
                <th className="w-48 px-4 py-2">{t('progress')}</th>
              </tr>
            </thead>
            <tbody className="stagger divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.id} className="hover:bg-indigo-50/40">
                  <td className={`border-l-4 px-4 py-2 ${healthStyle[p.health].strip}`}>
                    <Link to={`/projects/${p.id}`} className="font-medium text-blue-700 hover:underline">{p.name}</Link>
                    <div className="text-xs text-slate-500">
                      {t('tasksSummary', { done: p.doneCount, total: p.taskCount })}
                      {p.delayedCount > 0 && <span className="ml-2 text-red-600">{t('delayedCount', { n: p.delayedCount })}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-2"><Badge tone={statusTone[p.status]}>{projectStatusLabel(p.status)}</Badge></td>
                  <td className="px-4 py-2"><HealthBadge health={p.health} title={healthTitle(p)} /></td>
                  <td className="px-4 py-2">{p.owner.displayName ?? p.owner.username}</td>
                  <td className="px-4 py-2 text-xs">{p.planStart ? `${formatDate(p.planStart)} - ${formatDate(p.planEnd)}` : <span className="text-slate-400">{t('noTasksYet')}</span>}</td>
                  <td className="px-4 py-2"><ProgressBar value={p.progress} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 && view === 'grid' && (
        <div className="stagger grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => <ProjectCard key={p.id} project={p} />)}
        </div>
      )}

      {filtered.length > 0 && view === 'kanban' && (
        <div className="stagger grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {projectStatuses.map((s) => {
            const column = filtered.filter((p) => p.status === s);
            return (
              <div key={s} className="rounded-lg bg-slate-100 p-2">
                <div className="mb-2 flex items-center justify-between px-1 text-sm font-medium text-slate-700">
                  {projectStatusLabel(s)}
                  <span className="text-xs text-slate-500">{column.length}</span>
                </div>
                <div className="space-y-2">
                  {column.map((p) => <ProjectCard key={p.id} project={p} compact />)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProjectCard({ project: p, compact }: { project: ProjectSummary; compact?: boolean }) {
  return (
    <Link
      to={`/projects/${p.id}`}
      className={`card-hover block rounded-xl border border-l-4 border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-200 ${healthStyle[p.health].strip}`}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-medium text-slate-800">{p.name}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {!compact && <Badge tone={statusTone[p.status]}>{projectStatusLabel(p.status)}</Badge>}
            <HealthBadge health={p.health} title={healthTitle(p)} />
          </div>
        </div>
        <ProgressRing value={p.progress} size={compact ? 38 : 46} />
      </div>
      {!compact && p.description && <p className="mt-2 line-clamp-2 text-xs text-slate-500">{p.description}</p>}
      <div className="mt-3 flex justify-between text-xs text-slate-500">
        <span>{t('tasksSummary', { done: p.doneCount, total: p.taskCount })}</span>
        {p.delayedCount > 0 && <span className="text-rose-600">{t('delayedCount', { n: p.delayedCount })}</span>}
      </div>
      {!compact && <div className="mt-1 text-xs text-slate-400">{p.planStart ? `${formatDate(p.planStart)} - ${formatDate(p.planEnd)}` : t('noTasksYet')}</div>}
    </Link>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
        <div className={`bar-grow h-full rounded-full ${value >= 100 ? 'bg-gradient-to-r from-emerald-400 to-emerald-600' : 'bg-gradient-to-r from-blue-400 to-indigo-500'}`} style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 text-right text-xs tabular-nums text-slate-600">{value}%</span>
    </div>
  );
}
