import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Task } from '../../api/projects';
import { Badge } from '../../components/ui/Table';
import { dayDate, toDayNum, todayStr } from '../../lib/dates';
import { formatDate, formatSlip } from '../../lib/format';
import { locale, t } from '../../lib/i18n';
import { milestonePoints, monthRange, monthStarts, stackLabels } from '../../lib/milestones';
import { autoRemarks, cancelReasonText, displayStatus, isStruck, statusLabel, statusMeta, type DisplayStatus } from '../../lib/taskStatus';
import { useUiStore, type MilestoneLayout } from '../../stores/uiStore';

type Props = {
  projectId: number;
  tasks: Task[];
  canEdit: (task: Task) => boolean;
  onEdit: (task: Task) => void;
};

type Range = { start: number; end: number };
type Counts = { done: number; total: number; inProgress: number; notStarted: number; delayed: number; cancelled: number };
const NO_COUNTS: Counts = { done: 0, total: 0, inProgress: 0, notStarted: 0, delayed: 0, cancelled: 0 };

const LABEL_W = 320;
/** Narrower topic column on phones so some of the timeline stays in view. */
const LABEL_W_SMALL = 180;

/**
 * Milestones tab. Two layouts of the project's main topics on a shared month axis:
 * - swimlane: one row per topic (expandable to sub-topics) with a ◆ on each due date
 * - timeline: a single line of ◆ due dates, the quickest read for executives
 */
export function MilestoneBoard({ projectId, tasks, canEdit, onEdit }: Props) {
  const layout = useUiStore((s) => s.milestoneLayout);
  const setLayout = useUiStore((s) => s.setMilestoneLayout);
  // Expanded topics are remembered per project, so a reload keeps them open.
  const expandedIds = useUiStore((s) => s.milestoneExpanded[projectId]);
  const saveExpanded = useUiStore((s) => s.setMilestoneExpanded);
  const expanded = useMemo(() => new Set(expandedIds ?? []), [expandedIds]);
  const toggle = (id: number) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    saveExpanded(projectId, [...next]);
  };

  const { roots, children, counts, range } = useMemo(() => {
    const children = new Map<number, Task[]>();
    for (const task of tasks) {
      if (task.parentId === null) continue;
      const list = children.get(task.parentId) ?? [];
      list.push(task);
      children.set(task.parentId, list);
    }
    // A topic's own sub-tasks (direct children only, Oat): done / total / delayed; cancelled work counted on its own.
    const counts = new Map<number, Counts>();
    for (const task of tasks) {
      const c = task.subTasks;
      if (c) counts.set(task.id, { done: c.done + c.doneLate, total: c.total - c.cancelled, inProgress: c.inProgress, notStarted: c.notStarted, delayed: c.delayed, cancelled: c.cancelled });
    }
    const roots = tasks.filter((task) => task.parentId === null);
    return { roots, children, counts, range: monthRange(tasks) };
  }, [tasks]);

  if (roots.length === 0) {
    return <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">{t('milestone.empty')}</div>;
  }

  const layouts: MilestoneLayout[] = ['swimlane', 'timeline'];
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-3">
          <div className="flex shrink-0 overflow-hidden rounded-md border border-slate-300" role="tablist">
            {layouts.map((l) => (
              <button
                key={l}
                role="tab"
                aria-selected={layout === l}
                onClick={() => setLayout(l)}
                className={`whitespace-nowrap px-3 py-1 ${layout === l ? 'bg-slate-800 text-white' : 'bg-white hover:bg-slate-50'}`}
              >
                {t(`milestone.layout.${l}` as const)}
              </button>
            ))}
          </div>
          <span className="text-slate-500">{t(layout === 'swimlane' ? 'milestone.summary' : 'milestone.timelineSummary', { n: roots.length })}</span>
        </div>
        {layout === 'swimlane' && (
          <div className="flex gap-2">
            <button
              className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50"
              onClick={() => saveExpanded(projectId, tasks.filter((task) => task.hasChildren).map((task) => task.id))}
            >
              {t('expandAll')}
            </button>
            <button className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50" onClick={() => saveExpanded(projectId, [])}>
              {t('collapseAll')}
            </button>
          </div>
        )}
      </div>

      {layout === 'swimlane' ? (
        <Swimlane roots={roots} childrenOf={children} counts={counts} range={range} expanded={expanded} onToggle={toggle} canEdit={canEdit} onEdit={onEdit} />
      ) : (
        <Timeline roots={roots} range={range} canEdit={canEdit} onEdit={onEdit} />
      )}
      <Legend />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Shared pieces

/** Width of an element, kept up to date when the window or layout changes. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function axis(range: Range) {
  const total = range.end - range.start + 1;
  return {
    /** Left edge of a day, as a % of the timeline width. */
    pct: (day: number) => ((day - range.start) / total) * 100,
    total,
  };
}

/** Month names along the top; with little room only every 2nd/3rd… month is named. */
function MonthHeader({ range, width }: { range: Range; width: number }) {
  const { pct } = axis(range);
  const months = monthStarts(range);
  const monthPx = width / Math.max(1, months.length);
  const every = Math.max(1, Math.ceil(46 / Math.max(1, monthPx)));
  const short = new Intl.DateTimeFormat(locale(), { month: 'short', timeZone: 'UTC' });
  const withYear = new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
  return (
    <>
      {months.map((m, i) => {
        const date = dayDate(m);
        if (i % every !== 0) return null;
        return (
          <span key={m} className="absolute top-1/2 -translate-y-1/2 whitespace-nowrap pl-1.5 text-xs font-medium text-slate-500" style={{ left: `${pct(Math.max(m, range.start))}%` }}>
            {(i === 0 || date.getUTCMonth() === 0 ? withYear : short).format(date)}
          </span>
        );
      })}
    </>
  );
}

/** Vertical month lines and the Today line over the whole body. */
function Grid({ range, todayLabel }: { range: Range; todayLabel?: boolean }) {
  const { pct } = axis(range);
  const today = toDayNum(todayStr());
  return (
    <div className="pointer-events-none absolute inset-0">
      {monthStarts(range).map((m) => (
        <div key={m} className="absolute inset-y-0 w-px bg-slate-100" style={{ left: `${pct(m)}%` }} />
      ))}
      {today >= range.start && today <= range.end && (
        <div className="absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-amber-400" style={{ left: `${pct(today) + 50 / axis(range).total}%` }}>
          {todayLabel && <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-amber-400 px-1 text-[10px] font-semibold text-white">{t('today')}</span>}
        </div>
      )}
    </div>
  );
}

function Diamond({ status, size, hollow, title }: { status: DisplayStatus; size: number; hollow?: boolean; title?: string }) {
  const hex = `#${statusMeta[status].hex}`;
  return (
    <span
      title={title}
      className="block rotate-45 rounded-[2px] shadow-sm ring-2 ring-white"
      style={{ width: size, height: size, background: hollow ? 'white' : hex, border: hollow ? '2px solid #8b5cf6' : undefined }}
    />
  );
}

function SlipTag({ days }: { days: number | null }) {
  if (!days) return null;
  return <span className={`font-semibold ${days > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{formatSlip(days)}</span>;
}

/** "Cancelled: <reason>" for a cancelled task (a parent cancelled through its sub-tasks has no reason of its own). */
const cancelText = (task: Task) => `${t('cancel.label')}: ${cancelReasonText(task)}`;

function taskTooltip(task: Task) {
  const lines = [`${task.wbs} ${task.name}`, `${t('col.plan')}: ${formatDate(task.planStart)} – ${formatDate(task.planEnd)}`];
  lines.push(`${t('col.actual')}: ${task.actualStart ? `${formatDate(task.actualStart)} – ${task.actualEnd ? formatDate(task.actualEnd) : t('ongoing')}` : t('notStartedShort')}`);
  if (task.baselineStart) lines.push(`${t('baseline.button')}: ${formatDate(task.baselineStart)} – ${formatDate(task.baselineEnd)}`);
  lines.push(`${t('col.progress')}: ${task.progress}%`);
  if (task.status === 'CANCELLED' && (task.cancelReason || !task.hasChildren)) lines.push(`${t('cancel.label')}: ${cancelReasonText(task)}`);
  lines.push(...autoRemarks(task));
  if (task.remark) lines.push(`${t('remark.label')}: ${task.remark}`);
  return lines.join('\n');
}

function Legend() {
  const statuses: DisplayStatus[] = ['DONE', 'DONE_LATE', 'DONE_PARTIAL', 'IN_PROGRESS', 'DELAYED', 'NOT_STARTED', 'CANCELLED'];
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
      {statuses.map((s) => (
        <span key={s} className="flex items-center gap-1.5">
          <Diamond status={s} size={9} />
          {statusLabel(s)}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <Diamond status="NOT_STARTED" size={9} hollow />
        {t('milestone.legendBaseline')}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 bg-amber-400" />
        {t('today')}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// A. Swimlane

function Swimlane(props: {
  roots: Task[];
  childrenOf: Map<number, Task[]>;
  counts: Map<number, Counts>;
  range: Range;
  expanded: Set<number>;
  onToggle: (id: number) => void;
  canEdit: (task: Task) => boolean;
  onEdit: (task: Task) => void;
}) {
  const { roots, childrenOf, counts, range, expanded } = props;
  const [headerRef, width] = useWidth<HTMLDivElement>();
  const [outerRef, outerWidth] = useWidth<HTMLDivElement>();
  const labelW = outerWidth && outerWidth < 640 ? LABEL_W_SMALL : LABEL_W;

  const rows: Task[] = [];
  const add = (task: Task) => {
    rows.push(task);
    if (task.hasChildren && expanded.has(task.id)) (childrenOf.get(task.id) ?? []).forEach(add);
  };
  roots.forEach(add);

  return (
    <div ref={outerRef} className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <div style={{ minWidth: labelW + 540 }}>
        <div className="sticky top-0 z-20 flex h-9 border-b border-slate-200 bg-slate-800 text-white">
          <div className="sticky left-0 z-10 flex shrink-0 items-center bg-slate-800 px-4 text-xs font-semibold uppercase tracking-wide" style={{ width: labelW }}>
            {t('milestone.mainTopic')}
          </div>
          <div ref={headerRef} className="relative flex-1 border-l border-slate-700 [&_span]:text-slate-200">
            <MonthHeader range={range} width={width} />
          </div>
        </div>
        <div className="relative">
          <div className="absolute inset-y-0 right-0" style={{ left: labelW }}>
            <Grid range={range} />
          </div>
          {rows.map((task, i) => (
            <SwimRow
              key={task.id}
              task={task}
              zebra={i % 2 === 1}
              counts={counts.get(task.id) ?? NO_COUNTS}
              range={range}
              labelW={labelW}
              open={expanded.has(task.id)}
              onToggle={() => props.onToggle(task.id)}
              onEdit={props.canEdit(task) ? () => props.onEdit(task) : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function SwimRow(props: { task: Task; zebra: boolean; counts: Counts; range: Range; labelW: number; open: boolean; onToggle: () => void; onEdit?: () => void }) {
  const { task, counts, range, labelW } = props;
  const compact = labelW < LABEL_W;
  const root = task.level === 0;
  const status = displayStatus(task);
  const meta = statusMeta[status];
  const hex = `#${meta.hex}`;
  const { pct, total } = axis(range);
  const dayPct = 100 / total;
  const planStart = toDayNum(task.planStart);
  const planEnd = toDayNum(task.planEnd);
  const dueLeft = pct(planEnd) + dayPct; // end of the due day
  const actualStart = task.actualStart ? toDayNum(task.actualStart) : null;
  const actualEnd = task.actualEnd ? toDayNum(task.actualEnd) : actualStart !== null ? Math.max(actualStart, toDayNum(todayStr())) : null;
  // Unfinished work ends on the Today line (the middle of today), finished work at the end of its last day.
  const actualTail = task.actualEnd ? dayPct : dayPct / 2;
  const barH = root ? 14 : 10;
  const labelOnLeft = dueLeft > 82;

  return (
    <div className={`group flex border-b border-slate-100 ${root ? 'h-14' : 'h-10'} ${root ? 'bg-indigo-50/40' : props.zebra ? 'bg-slate-50/60' : 'bg-white'} hover:bg-sky-50/60`}>
      <div
        className={`sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-slate-200 pr-3 ${root ? 'bg-indigo-50' : props.zebra ? 'bg-slate-50' : 'bg-white'}`}
        style={{ width: labelW, paddingLeft: (compact ? 6 : 12) + task.level * (compact ? 10 : 18) }}
      >
        <Chevron open={props.open} visible={task.hasChildren} onClick={props.onToggle} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-400">{task.wbs}</span>
            <button
              className={`truncate text-left ${root ? 'text-sm font-semibold text-slate-800' : 'text-[13px] text-slate-700'} ${task.hasChildren ? 'hover:text-indigo-700' : 'cursor-default'} ${
                isStruck(task) ? 'text-stone-500 line-through' : ''
              }`}
              onClick={() => task.hasChildren && props.onToggle()}
              title={task.name}
            >
              {task.name}
            </button>
            {props.onEdit && (
              <button className="rounded px-1 text-slate-400 opacity-0 hover:bg-slate-200 hover:text-slate-700 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100" title={t('edit')} onClick={props.onEdit}>
                ✎
              </button>
            )}
          </div>
          {isStruck(task) && !compact && !(root && task.hasChildren) ? (
            <div className="truncate text-[11px] text-rose-700" title={cancelReasonText(task)}>
              ⊘ {cancelText(task)}
            </div>
          ) : root && !compact && task.hasChildren && (
            <div className="flex flex-wrap gap-x-2 text-[11px] leading-tight text-slate-500">
              <span>{t('milestone.subtasks', { done: counts.done, total: counts.total })}</span>
              {counts.inProgress > 0 && <span className="text-blue-600">{t('auto.inProgress', { n: counts.inProgress })}</span>}
              {counts.notStarted > 0 && <span>{t('auto.notStarted', { n: counts.notStarted })}</span>}
              {counts.delayed > 0 && <span className="text-rose-600">{t('milestone.delayedCount', { n: counts.delayed })}</span>}
              {counts.cancelled > 0 && <span className="text-stone-600">⊘ {t('milestone.cancelledCount', { n: counts.cancelled })}</span>}
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-xs font-semibold tabular-nums" style={{ color: hex }}>{task.progress}%</span>
          {root && !compact && <Badge tone={meta.badge}>{statusLabel(status)}</Badge>}
        </div>
      </div>

      <div className="relative flex-1" title={taskTooltip(task)}>
        {/* Baseline (thin violet line above the plan bar) */}
        {task.baselineStart && task.baselineEnd && (
          <div
            className="absolute h-[3px] rounded-full bg-violet-400"
            style={{
              left: `${pct(toDayNum(task.baselineStart))}%`,
              width: `${Math.max(dayPct, pct(toDayNum(task.baselineEnd)) + dayPct - pct(toDayNum(task.baselineStart)))}%`,
              top: `calc(50% - ${barH / 2 + 6}px)`,
            }}
          />
        )}
        {/* Plan bar with the progress filled in */}
        <div
          className="bar-grow absolute overflow-hidden rounded-full"
          style={{
            left: `${pct(planStart)}%`,
            width: `${Math.max(dayPct, dueLeft - pct(planStart))}%`,
            height: barH,
            top: `calc(50% - ${barH / 2}px)`,
            background: `#${meta.lightHex}`,
            boxShadow: `inset 0 0 0 1px ${hex}55`,
          }}
        >
          {status === 'CANCELLED' && <div className="bg-hatch-cancel absolute inset-0 opacity-60" />}
          <div className="h-full rounded-full" style={{ width: `${task.progress}%`, background: hex }} />
        </div>
        {/* Actual (thin line below the bar) */}
        {actualStart !== null && actualEnd !== null && (
          <div
            className="absolute h-1 rounded-full"
            style={{
              left: `${pct(actualStart)}%`,
              width: `${Math.max(actualTail, pct(actualEnd) + actualTail - pct(actualStart))}%`,
              top: `calc(50% + ${barH / 2 + 3}px)`,
              background: hex,
            }}
          />
        )}
        {/* Due date */}
        <div className="absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: `${dueLeft}%` }}>
          <Diamond status={status} size={root ? 14 : 10} />
        </div>
        <span
          className={`absolute top-1/2 z-20 -translate-y-1/2 whitespace-nowrap rounded bg-white/90 px-1 text-[11px] tabular-nums text-slate-600 ${labelOnLeft ? '-ml-2 -translate-x-full' : 'ml-2'}`}
          style={{ left: `${labelOnLeft ? pct(planStart) : dueLeft}%` }}
        >
          {status === 'CANCELLED' ? (
            <span className="inline-block max-w-[260px] truncate align-bottom font-medium text-stone-600">⊘ {t('cancel.badge')} · {formatDate(task.planEnd)}</span>
          ) : (
            <>
              {formatDate(task.planEnd)} <SlipTag days={task.slipDays} />
            </>
          )}
        </span>
      </div>
    </div>
  );
}

function Chevron({ open, visible, onClick }: { open: boolean; visible: boolean; onClick: () => void }) {
  if (!visible) return <span className="w-5 shrink-0" />;
  return (
    <button onClick={onClick} aria-expanded={open} className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs text-slate-500 hover:bg-slate-200">
      <span className={`transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// B. Timeline: one line of diamonds

const CARD_W = 168;
const CARD_H = 44;
const LEVEL_H = 56;

function Timeline({ roots, range, canEdit, onEdit }: { roots: Task[]; range: Range; canEdit: (task: Task) => boolean; onEdit: (task: Task) => void }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const { pct, total } = axis(range);
  const dayPct = 100 / total;
  const points = milestonePoints(roots);
  const xOf = (day: number) => ((pct(day) + dayPct) / 100) * width;
  const levels = stackLabels(points.map((p) => xOf(p.day)), CARD_W, width);
  const up = Math.max(1, ...levels.map((l) => (l < 0 ? -l : 0)));
  const down = Math.max(1, ...levels.map((l) => (l > 0 ? l : 0)));
  const axisY = 34 + up * LEVEL_H;
  const height = axisY + down * LEVEL_H + 8;

  return (
    <div className="min-h-0 shrink overflow-auto rounded-xl border border-slate-200 bg-white px-5 pb-8 pt-4 shadow-sm">
      <div ref={ref} className="relative min-w-[720px]" style={{ height }}>
        <div className="absolute inset-x-0 top-0 h-6">
          <MonthHeader range={range} width={width} />
        </div>
        <div className="absolute inset-x-0 bottom-0" style={{ top: 26 }}>
          <Grid range={range} todayLabel />
        </div>
        {/* Phase spans along the axis, then the axis itself */}
        {points.map((p) => (
          <div
            key={`span-${p.task.id}`}
            className="absolute h-1.5 rounded-full opacity-30"
            style={{
              left: `${pct(toDayNum(p.task.planStart))}%`,
              width: `${Math.max(dayPct, pct(toDayNum(p.task.planEnd)) + dayPct - pct(toDayNum(p.task.planStart)))}%`,
              top: axisY - 3,
              background: `#${statusMeta[p.status].hex}`,
            }}
          />
        ))}
        <div className="absolute inset-x-0 h-0.5 rounded bg-slate-300" style={{ top: axisY - 1 }} />

        {points.map((p, i) => {
          const level = levels[i];
          const x = xOf(p.day);
          const left = Math.min(Math.max(0, x - CARD_W / 2), Math.max(0, width - CARD_W));
          const above = level < 0;
          const n = Math.abs(level);
          const cardTop = above ? axisY - 14 - CARD_H - (n - 1) * LEVEL_H : axisY + 14 + (n - 1) * LEVEL_H;
          const stemTop = above ? cardTop + CARD_H : axisY;
          const stemH = above ? axisY - stemTop : cardTop - axisY;
          const hex = `#${statusMeta[p.status].hex}`;
          const edit = canEdit(p.task) ? () => onEdit(p.task) : undefined;
          return (
            <div key={p.task.id}>
              {p.baselineDay !== null && (
                <>
                  <div
                    className="absolute border-t-2 border-dashed border-violet-400"
                    style={{ left: Math.min(xOf(p.baselineDay), x), width: Math.abs(x - xOf(p.baselineDay)), top: axisY - 1 }}
                  />
                  <div className="absolute z-10 -translate-x-1/2 -translate-y-1/2" style={{ left: xOf(p.baselineDay), top: axisY }}>
                    <Diamond status={p.status} size={11} hollow title={`${t('baseline.button')}: ${formatDate(p.task.baselineEnd)}`} />
                  </div>
                </>
              )}
              <div className="absolute w-px" style={{ left: x, top: stemTop, height: stemH, background: `${hex}88` }} />
              <div className="absolute z-20 -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: axisY }}>
                <Diamond status={p.status} size={15} />
              </div>
              <button
                type="button"
                onClick={edit}
                title={taskTooltip(p.task)}
                className={`absolute z-20 overflow-hidden rounded-md border border-slate-200 bg-white px-2 py-1 text-left shadow-sm transition-shadow ${edit ? 'hover:shadow-md' : 'cursor-default'}`}
                style={{ left, top: cardTop, width: CARD_W, height: CARD_H, borderLeft: `4px solid ${hex}` }}
              >
                <div className={`truncate text-xs font-semibold ${isStruck(p.task) ? 'text-stone-500 line-through' : 'text-slate-800'}`}>
                  <span className="mr-1 font-normal text-slate-400">{p.task.wbs}</span>
                  {p.task.name}
                </div>
                {p.status === 'CANCELLED' ? (
                  <div className="truncate text-[11px] font-medium text-rose-700">⊘ {cancelText(p.task)}</div>
                ) : (
                <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] tabular-nums text-slate-500">
                  <span>{formatDate(p.task.status === 'DONE' && p.task.actualEnd ? p.task.actualEnd : p.task.planEnd)}</span>
                  <span className="font-medium" style={{ color: hex }}>{p.task.progress}%</span>
                  <SlipTag days={p.task.slipDays} />
                </div>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

