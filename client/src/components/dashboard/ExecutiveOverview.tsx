import { Link } from 'react-router-dom';
import type { ProjectSummary, Task } from '../../api/projects';
import { toDayNum, todayStr } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { t } from '../../lib/i18n';
import { displayStatus, statusLabel } from '../../lib/taskStatus';
import { HealthBadge, healthStyle, type Health } from '../ui/Health';
import { Icon } from '../ui/Icon';
import { Skeleton } from '../ui/Skeleton';

const order: Health[] = ['RED', 'AMBER', 'GREEN', 'NONE'];
const MILESTONE_DAYS = 30;
const LIST_LIMIT = 6;

type Props = { projects: ProjectSummary[]; tasksByProject: Map<number, Task[]>; tasksLoading: boolean };

/**
 * Portfolio overview for executives: one sentence + status bar, every active project with
 * plan vs actual, what needs attention, and the milestones coming up.
 */
export function ExecutiveOverview({ projects, tasksByProject, tasksLoading }: Props) {
  const today = toDayNum(todayStr());
  const counts: Record<Health, number> = { GREEN: 0, AMBER: 0, RED: 0, NONE: 0 };
  for (const p of projects) counts[p.health]++;
  const sorted = [...projects].sort(
    (a, b) => order.indexOf(a.health) - order.indexOf(b.health) || a.actualProgress - a.plannedProgress - (b.actualProgress - b.plannedProgress),
  );
  // Projects with nothing to rate yet (no tasks) would drag the averages towards 0%.
  const rated = projects.filter((p) => p.health !== 'NONE');
  const planned = avg(rated.map((p) => p.plannedProgress));
  const actual = avg(rated.map((p) => p.actualProgress));
  const gap = actual - planned;

  // Late work and upcoming milestones across the projects whose tasks are loaded.
  const late: { task: Task; project: ProjectSummary; daysLate: number }[] = [];
  const milestones: { task: Task; project: ProjectSummary; daysLeft: number }[] = [];
  const nextMilestone = new Map<number, Task>();
  for (const project of projects) {
    for (const task of tasksByProject.get(project.id) ?? []) {
      const end = toDayNum(task.planEnd);
      const done = task.status === 'DONE' || task.status === 'CANCELLED';
      if (!task.hasChildren && !done && end < today) late.push({ task, project, daysLate: today - end });
      if (task.level === 0 && !done && end >= today) {
        if (end <= today + MILESTONE_DAYS) milestones.push({ task, project, daysLeft: end - today });
        const current = nextMilestone.get(project.id);
        if (!current || end < toDayNum(current.planEnd)) nextMilestone.set(project.id, task);
      }
    }
  }
  late.sort((a, b) => b.daysLate - a.daysLate);
  milestones.sort((a, b) => a.daysLeft - b.daysLeft);

  if (projects.length === 0) return null;

  return (
    <div className="space-y-4">
      {/* 1. The answer in one sentence, with the status split as a bar. */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-medium text-slate-500">
          <Icon name="chart" className="h-4 w-4 text-indigo-500" /> {t('ov.title')}
        </h2>
        <p className="text-lg font-semibold text-slate-800 sm:text-xl">
          {t('ov.headline', { n: projects.length, green: counts.GREEN, amber: counts.AMBER, red: counts.RED })}
        </p>
        <div className="mt-3 flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={t('ov.headline', { n: projects.length, green: counts.GREEN, amber: counts.AMBER, red: counts.RED })}>
          {(['GREEN', 'AMBER', 'RED', 'NONE'] as Health[]).map((h) =>
            counts[h] ? (
              <div key={h} className={`${healthStyle[h].dot} bar-smooth`} style={{ width: `${(counts[h] / projects.length) * 100}%` }} title={`${t(`exec.rag.${h}` as const)}: ${counts[h]}`} />
            ) : null,
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600">
          {(['GREEN', 'AMBER', 'RED', 'NONE'] as Health[]).filter((h) => h !== 'NONE' || counts.NONE).map((h) => (
            <span key={h} className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${healthStyle[h].dot}`} />
              {t(`exec.rag.${h}` as const)} <b className="tabular-nums text-slate-800">{counts[h]}</b>
            </span>
          ))}
          <span className="ml-auto text-slate-600">
            {t('ov.portfolioPct', { plan: planned, actual })}{' '}
            <b className="text-slate-800">{gap === 0 ? t('ov.onPlan') : gap < 0 ? t('ov.behind', { n: -gap }) : t('ov.ahead', { n: gap })}</b>
          </span>
        </div>
      </section>

      {/* 2. Every active project, worst first. */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4">
          <h2 className="font-semibold text-slate-800">{t('ov.statusTitle')}</h2>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-block h-2 w-5 rounded-full bg-indigo-500" /> {t('exec.actualPct')}
            <span className="ml-2 inline-block h-3 w-0.5 bg-slate-800" /> {t('ov.planToday')}
          </span>
        </div>
        {/* Phones: one card per project instead of a table that scrolls sideways. */}
        <ul className="mt-2 divide-y divide-slate-100 sm:hidden">
          {sorted.map((p) => {
            const variance = p.actualProgress - p.plannedProgress;
            return (
              <li key={p.id} className="space-y-1.5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <Link to={`/projects/${p.id}`} className="line-clamp-2 min-w-0 font-medium text-slate-800">{p.name}</Link>
                  <HealthBadge health={p.health} />
                </div>
                <Bullet actual={p.actualProgress} plan={p.plannedProgress} />
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
                  <span className={variance < 0 ? 'font-medium text-rose-700' : ''}>
                    {t('ov.variance')}: {variance < 0 ? '▼' : variance > 0 ? '▲' : '•'} {Math.abs(variance)} {t('ov.pts')}
                  </span>
                  <span>{t('ov.finish')}: {p.planEnd ? formatDate(p.planEnd) : '-'}</span>
                  <span className={p.delayedCount ? 'font-semibold text-rose-700' : ''}>{t('ov.lateTasks')}: {p.delayedCount}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="mt-2 w-full min-w-[760px] text-left text-sm">
            <thead className="border-y border-slate-100 bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2 font-medium">{t('status')}</th>
                <th className="px-3 py-2 font-medium">{t('ov.project')}</th>
                <th className="w-64 px-3 py-2 font-medium">{t('ov.progressVsPlan')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('ov.variance')}</th>
                <th className="px-3 py-2 font-medium">{t('ov.finish')}</th>
                <th className="px-3 py-2 text-right font-medium">{t('ov.lateTasks')}</th>
                <th className="px-5 py-2 font-medium">{t('ov.nextMilestone')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.map((p) => {
                const variance = p.actualProgress - p.plannedProgress;
                const next = nextMilestone.get(p.id);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5"><HealthBadge health={p.health} /></td>
                    <td className="max-w-56 px-3 py-2.5">
                      <Link to={`/projects/${p.id}`} className="line-clamp-2 font-medium text-slate-800 hover:text-indigo-700">{p.name}</Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <Bullet actual={p.actualProgress} plan={p.plannedProgress} />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span className={`inline-flex items-center gap-0.5 font-medium ${variance < 0 ? 'text-rose-700' : 'text-slate-700'}`}>
                        {variance < 0 ? '▼' : variance > 0 ? '▲' : '•'} {Math.abs(variance)} {t('ov.pts')}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">{p.planEnd ? formatDate(p.planEnd) : '-'}</td>
                    <td className={`px-3 py-2.5 text-right tabular-nums ${p.delayedCount ? 'font-semibold text-rose-700' : 'text-slate-400'}`}>{p.delayedCount}</td>
                    <td className="px-5 py-2.5 text-xs text-slate-600">
                      {tasksLoading && !tasksByProject.has(p.id) ? (
                        <Skeleton className="h-4 w-32" />
                      ) : next ? (
                        <>
                          <div className="line-clamp-1 font-medium text-slate-700">{next.name}</div>
                          <div>{formatDate(next.planEnd)}</div>
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3 + 4. What needs a decision, and what is due soon. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
            <Icon name="alert" className="h-4 w-4 text-rose-500" /> {t('ov.attentionTitle')}
            {late.length > 0 && <span className="text-sm font-normal text-slate-500">· {late.length}</span>}
          </h2>
          {tasksLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : late.length === 0 ? (
            <p className="text-sm text-slate-500">{t('ov.noLate')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {late.slice(0, LIST_LIMIT).map(({ task, project, daysLate }) => (
                <li key={task.id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <Link to={`/projects/${project.id}`} className="line-clamp-1 font-medium text-slate-800 hover:text-indigo-700">{task.name}</Link>
                    <div className="truncate text-xs text-slate-500">
                      {project.name} · {task.assignees.map((a) => a.name).join(', ') || t('ov.noPic')}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                    {t('ov.daysLate', { n: daysLate })}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {late.length > LIST_LIMIT && <p className="mt-2 text-xs text-slate-500">{t('ov.more', { n: late.length - LIST_LIMIT })}</p>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
            <Icon name="calendar" className="h-4 w-4 text-indigo-500" /> {t('ov.milestonesTitle', { n: MILESTONE_DAYS })}
          </h2>
          {tasksLoading ? (
            <Skeleton className="h-32 w-full" />
          ) : milestones.length === 0 ? (
            <p className="text-sm text-slate-500">{t('ov.noMilestones')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {milestones.slice(0, LIST_LIMIT).map(({ task, project, daysLeft }) => {
                const status = displayStatus(task);
                return (
                  <li key={task.id} className="flex items-center gap-3 py-2 text-sm">
                    <span className="flex w-12 shrink-0 flex-col items-center rounded-md bg-indigo-50 py-1 text-indigo-700">
                      <span className="text-base font-semibold leading-none tabular-nums">{daysLeft}</span>
                      <span className="text-[10px]">{t('ov.daysUnit')}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link to={`/projects/${project.id}`} className="line-clamp-1 font-medium text-slate-800 hover:text-indigo-700">{task.name}</Link>
                      <div className="truncate text-xs text-slate-500">{project.name} · {formatDate(task.planEnd)}</div>
                    </div>
                    <span className="shrink-0 text-right text-xs text-slate-600">
                      <span className="block font-semibold tabular-nums text-slate-800">{task.progress}%</span>
                      {statusLabel(status)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {milestones.length > LIST_LIMIT && <p className="mt-2 text-xs text-slate-500">{t('ov.more', { n: milestones.length - LIST_LIMIT })}</p>}
        </section>
      </div>
    </div>
  );
}

const avg = (values: number[]) => (values.length ? Math.round(values.reduce((s, v) => s + v, 0) / values.length) : 0);

/** Bullet bar: actual progress as the bar, where the plan says we should be today as a tick. */
function Bullet({ actual, plan }: { actual: number; plan: number }) {
  return (
    <div className="flex items-center gap-2" title={`${t('exec.actualPct')} ${actual}% · ${t('ov.planToday')} ${plan}%`}>
      <div className="relative h-2.5 flex-1 rounded-full bg-slate-100">
        <div className="bar-smooth absolute inset-y-0 left-0 rounded-full bg-indigo-500" style={{ width: `${Math.min(100, actual)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 rounded-full bg-slate-800 ring-2 ring-white" style={{ left: `calc(${Math.min(100, plan)}% - 1px)` }} />
      </div>
      <span className="w-20 shrink-0 text-xs tabular-nums text-slate-600">
        <b className="text-slate-800">{actual}%</b> / {plan}%
      </span>
    </div>
  );
}
