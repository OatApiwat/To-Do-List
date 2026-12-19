import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { completeOccurrence } from '../api/routines';
import { alertError, toastSuccess } from '../lib/notify';
import { Link } from 'react-router-dom';
import { getDailyTasks, type DailyBucket } from '../api/me';
import { listProjects, listTasks } from '../api/projects';
import { MiniSCurve } from '../components/dashboard/charts';
import { ExecutiveOverview } from '../components/dashboard/ExecutiveOverview';
import type { Task } from '../api/projects';
import { ProgressBar, ProjectList } from '../components/projects/ProjectList';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon, type IconName } from '../components/ui/Icon';
import { Skeleton, SkeletonRows } from '../components/ui/Skeleton';
import { formatDate } from '../lib/format';
import { t } from '../lib/i18n';
import { buildSCurve } from '../lib/projectHealth';
import { useCountUp } from '../lib/useCountUp';
import { useAuthStore } from '../stores/authStore';

const buckets: { key: DailyBucket; tone: string; dot: string }[] = [
  { key: 'OVERDUE', tone: 'border-rose-200 bg-rose-50 text-rose-700', dot: 'bg-rose-500' },
  { key: 'DUE_TODAY', tone: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-400' },
  { key: 'ONGOING', tone: 'border-sky-200 bg-sky-50 text-sky-700', dot: 'bg-sky-500' },
];

/** The S-curve loads every active project's tasks; cap it so huge portfolios stay quick. */
const CURVE_PROJECT_LIMIT = 20;

export function DashboardPage() {
  const user = useAuthStore((s) => s.user)!;
  const projects = useQuery({ queryKey: ['projects'], queryFn: listProjects });
  const daily = useQuery({ queryKey: ['daily-tasks'], queryFn: getDailyTasks });
  const tasks = daily.data?.tasks ?? [];
  const routines = daily.data?.routines ?? [];
  const queryClient = useQueryClient();
  const [ticking, setTicking] = useState<string | null>(null);
  async function tickRoutine(routineId: number, dueDate: string) {
    setTicking(`${routineId}:${dueDate}`);
    try {
      await completeOccurrence(routineId, dueDate);
      await Promise.all(['daily-tasks', 'routines', 'routine'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toastSuccess(t('routine.toastDone'));
    } catch (e) {
      alertError(e);
    } finally {
      setTicking(null);
    }
  }
  const active = (projects.data ?? []).filter((p) => p.status === 'ACTIVE');
  // Projects without tasks have no progress to report, so they stay out of the average.
  const rated = active.filter((p) => p.health !== 'NONE');
  const avgProgress = rated.length ? Math.round(rated.reduce((sum, p) => sum + p.actualProgress, 0) / rated.length) : 0;
  const needAttention = active.filter((p) => p.health === 'RED' || p.health === 'AMBER').length;
  const portfolioLate = active.reduce((sum, p) => sum + p.delayedCount, 0);
  const isExecutive = user.role === 'EXECUTIVE';
  // Regular users mostly need their own work first; managers and executives the portfolio.
  const dailyFirst = user.role === 'USER';

  const curveProjects = active.slice(0, CURVE_PROJECT_LIMIT);
  const taskQueries = useQueries({
    queries: curveProjects.map((p) => ({ queryKey: ['project', p.id, 'tasks'], queryFn: () => listTasks(p.id) })),
  });
  const curveLoading = projects.isLoading || taskQueries.some((q) => q.isLoading);
  // useQueries returns a new array each render, so key the memo on when each list last changed.
  const curveKey = taskQueries.map((q) => q.dataUpdatedAt).join();
  const curve = useMemo(() => buildSCurve(taskQueries.flatMap((q) => q.data ?? [])), [curveKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const tasksByProject = useMemo(() => {
    const map = new Map<number, Task[]>();
    taskQueries.forEach((q, i) => q.data && map.set(curveProjects[i].id, q.data));
    return map;
  }, [curveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const kpis: { label: string; value: number; suffix?: string; icon: IconName; tone: string; danger?: boolean }[] = [
    { label: t('statProjects'), value: active.length, icon: 'folder', tone: 'from-indigo-500 to-violet-500' },
    { label: t('ov.kpiAttention'), value: needAttention, icon: 'alert', tone: 'from-amber-500 to-orange-400', danger: true },
    { label: t('ov.kpiLate'), value: portfolioLate, icon: 'calendar', tone: 'from-rose-500 to-pink-500', danger: true },
    { label: t('dash.avgProgress'), value: avgProgress, suffix: '%', icon: 'trend', tone: 'from-emerald-500 to-teal-400' },
  ];

  const dailySection = (
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Icon name="calendar" className="h-5 w-5 text-sky-500" /> {t('dailyTasks')}
          </h2>
          {daily.data && <span className="text-xs text-slate-500">{t('dailyTasksDate', { date: formatDate(daily.data.today) })}</span>}
        </div>
        {daily.isLoading && <SkeletonRows rows={3} />}
        {daily.data && !daily.data.hasPic && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{t('noPicLinked')}</p>}
        {daily.data?.hasPic && tasks.length === 0 && routines.length === 0 && <EmptyState title={t('noDailyTasks')} hint={t('dash.allClear')} />}
        <div className="space-y-4">
          {routines.length > 0 && (
            <div>
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
                <Icon name="repeat" className="h-3 w-3" />
                {t('routine.dailyHeading')} · {routines.length}
              </div>
              <ul className="stagger divide-y divide-slate-100 rounded-lg border border-slate-100">
                {routines.map((r) => (
                  <li key={`${r.routineId}:${r.dueDate}`} className="flex items-center gap-4 px-3 py-2 text-sm hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <Link to="/routines" className="font-medium text-slate-800 hover:text-indigo-700">{r.name}</Link>
                      <div className="text-xs text-slate-500">{t('nav.routines')}</div>
                    </div>
                    <span className={`text-xs ${r.bucket === 'OVERDUE' ? 'text-rose-600' : 'text-amber-700'}`}>
                      {r.bucket === 'OVERDUE' ? t('routine.missedOn', { date: formatDate(r.dueDate) }) : t('routine.dueToday')}
                    </span>
                    <button
                      disabled={ticking === `${r.routineId}:${r.dueDate}`}
                      onClick={() => tickRoutine(r.routineId, r.dueDate)}
                      className="flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Icon name="check" className="h-3.5 w-3.5" /> {t('routine.markDone')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {buckets.map(({ key, tone, dot }) => {
            const items = tasks.filter((x) => x.bucket === key);
            if (items.length === 0) return null;
            return (
              <div key={key}>
                <div className={`mb-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                  {t(`bucket.${key}` as const)} · {items.length}
                </div>
                <ul className="stagger divide-y divide-slate-100 rounded-lg border border-slate-100">
                  {items.map((task) => (
                    <li key={task.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm hover:bg-slate-50 sm:flex-nowrap">
                      <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
                        <Link to={`/projects/${task.project.id}?task=${task.id}`} className="font-medium text-slate-800 hover:text-indigo-700">{task.name}</Link>
                        <div className="truncate text-xs text-slate-500">
                          {task.project.name}
                          {task.parentName && ` › ${task.parentName}`}
                        </div>
                      </div>
                      <span className={`shrink-0 text-xs ${key === 'OVERDUE' ? 'text-rose-600' : 'text-slate-500'}`}>{t('dueOn', { date: formatDate(task.planEnd) })}</span>
                      <div className="ml-auto w-28 shrink-0 sm:ml-0 sm:w-36"><ProgressBar value={task.progress} /></div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
  );

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-sky-500 px-6 py-5 text-white shadow-lg shadow-indigo-200">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-32 h-40 w-40 rounded-full bg-white/10" />
        <h1 className="relative text-2xl font-semibold">{t('dashboardTitle')}</h1>
        <p className="relative text-sm text-indigo-100">{t('greeting', { name: user.displayName || user.username })}</p>
      </div>

      <div className="stagger grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => <Stat key={k.label} {...k} loading={projects.isLoading} />)}
      </div>

      {dailyFirst && dailySection}
      {!dailyFirst && <ExecutiveOverview projects={active} tasksByProject={tasksByProject} tasksLoading={curveLoading} />}

      <section className="card-hover rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
          <Icon name="trend" className="h-4 w-4 text-indigo-500" /> {t('dash.sCurve')}
        </h2>
        {curveLoading ? <Skeleton className="h-40 w-full" /> : curve ? <MiniSCurve curve={curve} /> : <p className="text-sm text-slate-500">{t('dash.noActive')}</p>}
      </section>

      {!dailyFirst && !isExecutive && dailySection}
      {dailyFirst && <ExecutiveOverview projects={active} tasksByProject={tasksByProject} tasksLoading={curveLoading} />}

      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Icon name="folder" className="h-5 w-5 text-indigo-500" /> {t(user.role === 'ADMIN' || user.role === 'EXECUTIVE' ? 'allProjects' : 'myProjects')}
        </h2>
        <ProjectList projects={projects.data ?? []} loading={projects.isLoading} />
      </section>
    </div>
  );
}

function Stat({ label, value, suffix = '', icon, tone, danger, loading }: { label: string; value: number; suffix?: string; icon: IconName; tone: string; danger?: boolean; loading: boolean }) {
  const shown = useCountUp(loading ? 0 : value);
  return (
    <div className="card-hover flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md ${tone}`}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <div className="truncate text-xs text-slate-500">{label}</div>
        {loading ? (
          <Skeleton className="mt-1 h-7 w-12" />
        ) : (
          <div className={`text-2xl font-semibold tabular-nums ${danger && value > 0 ? 'text-rose-600' : 'text-slate-800'}`}>
            {shown}
            {suffix}
          </div>
        )}
      </div>
    </div>
  );
}
