import { useVirtualizer } from '@tanstack/react-virtual';
import { createPortal } from 'react-dom';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { Task } from '../../api/projects';
import type { Holiday } from '../../api/types';
import { holidaysInRange } from '../../lib/holidays';
import { appDateOf, fromDayNum, toDayNum, todayStr } from '../../lib/dates';
import { formatDate, formatDateTime, formatSlip } from '../../lib/format';
import { t } from '../../lib/i18n';
import { textWidth } from '../../lib/textWidth';
import { pageZoom } from '../../lib/screenScale';
import { Icon } from '../ui/Icon';
import { LinkifiedText } from '../ui/LinkifiedText';
import { AttachmentsButton } from '../tasks/Attachments';
import { autoRemarks, cancelReasonShort, cancelReasonText, displayStatus, isStruck, statusLabel, statusMeta, SUB_COUNT_KEYS, subCountText } from '../../lib/taskStatus';
import { useGanttStore, type GanttColumnKey, type Zoom } from '../../stores/ganttStore';
import { headerSegments, PX_PER_DAY, timelineRange } from './timeline';

const ROW_HEIGHT = 48;
const HEADER_HEIGHT = 48;
// Vertical position of the two bars inside a row: Plan on top, Actual below.
const PLAN_TOP = 9;
const ACTUAL_TOP = 27;
const BAR_HEIGHT = 12;

type ColumnKey = GanttColumnKey;
type Column = { key: ColumnKey; width: number; align?: 'right' | 'center' };

/**
 * Text columns size to their longest content between these limits; longer text wraps to
 * two lines and is then cut with "…" (full text on hover).
 */
const FIT_LIMITS: Partial<Record<ColumnKey, { min: number; max: number }>> = {
  task: { min: 160, max: 360 },
  pic: { min: 80, max: 200 },
  remark: { min: 120, max: 320 },
};
const CELL_PADDING = 16 + 2;
/** Limits for widths the user drags. */
const MIN_COL = 40;
const MAX_COL = 600;
const clampWidth = (key: ColumnKey, w: number) => Math.round(Math.min(FIT_LIMITS[key]!.max, Math.max(FIT_LIMITS[key]!.min, w)));
/** Up to two lines, then "…"; breaks long words (Thai has no spaces) so nothing overflows. */
const CLAMP_2 = 'line-clamp-2 min-w-0 leading-tight [overflow-wrap:anywhere]';
const picNames = (task: Task) => task.assignees.map((a) => a.name).join(', ');
/**
 * Remark column text, this row's own notes only (Oat): the cancel reason (for cancelled tasks), then
 * the remark typed by people. Status counts and status text live in the Sub-tasks column.
 * A parent closed through its sub-tasks has no reason of its own: its Sub-tasks counts explain it.
 */
const remarkParts = (task: Task) => ({
  cancel:
    task.status === 'CANCELLED' && (task.cancelReason || !task.hasChildren) ? `${t('cancel.label')}: ${cancelReasonText(task)}` : '',
  remark: task.remark ?? '',
});

/** Sub-tasks column on a lowest-level task: its own status (Not started / In progress / Delayed N days / Completed…). */
const leafStatusText = (task: Task) => autoRemarks(task)[0] ?? statusLabel(displayStatus(task));

const fullColumns: Column[] = [
  { key: 'no', width: 48 },
  { key: 'task', width: 200 },
  { key: 'pic', width: 96 },
  { key: 'plan', width: 84 },
  { key: 'actual', width: 84 },
  { key: 'slip', width: 52, align: 'right' },
  { key: 'wd', width: 60, align: 'right' },
  { key: 'progress', width: 84 },
  { key: 'subs', width: 180 },
  { key: 'remark', width: 160 },
  { key: 'action', width: 124, align: 'center' },
];

export type GanttRow = { task: Task; matched: boolean };

export type GanttHandle = { scrollToToday: () => void };

type Props = {
  allTasks: Task[];
  rows: GanttRow[];
  /** Company holidays (Settings > Holidays), shaded on the timeline. */
  holidays: Holiday[];
  /** The project's setting: weekends are days off (shaded) or ordinary working days. */
  excludeWeekends: boolean;
  zoom: Zoom;
  hiddenColumns: ColumnKey[];
  collapsed: number[];
  canManage: boolean;
  canUpdateProgress: (task: Task) => boolean;
  onToggle: (taskId: number) => void;
  onAddChild: (task: Task) => void;
  onEdit: (task: Task) => void;
  onComplete: (task: Task) => void;
  onDelete: (task: Task) => void;
  onCancelTask: (task: Task) => void;
  onRestoreTask: (task: Task) => void;
  onDatesChange: (task: Task, planStart: string, planEnd: string) => void;
  /** Off while a filter or search hides rows, so a drop position is always what the user sees. */
  canReorder: boolean;
  onReorder: (task: Task, index: number) => void;
  /** Columns left out because the screen is too narrow for them (so the timeline keeps its share). */
  onAutoHiddenChange?: (keys: ColumnKey[]) => void;
};

/**
 * Share of the chart's width the task columns may take, so every screen (phone, tablet, 13" to
 * 16" laptop) keeps a similar split between the table and the timeline.
 */
const gridShare = (boardWidth: number) => (boardWidth < 640 ? 0.62 : boardWidth < 1024 ? 0.5 : 0.6);
/** Columns dropped first when they do not fit; the task name and the actions always stay. */
const DROP_ORDER: ColumnKey[] = ['slip', 'wd', 'subs', 'remark', 'actual', 'plan', 'pic', 'no', 'progress'];
/** Below this width (phones, tablets) the action buttons fold into one "⋯" menu per row. */
const COMPACT_ACTIONS_BELOW = 1024;
const COMPACT_ACTION_WIDTH = 44;

/** Row reordering: `target` is the new position among the dragged task's siblings; `lineTop` is where the drop line is drawn. */
type Reorder = { taskId: number; from: number; target: number; lineTop: number };

type DragMode = 'move' | 'start' | 'end';
type Drag = { taskId: number; mode: DragMode; originX: number; start: number; end: number; delta: number };

function dragDates(d: Drag) {
  if (d.mode === 'move') return { start: d.start + d.delta, end: d.end + d.delta };
  if (d.mode === 'start') return { start: Math.min(d.start + d.delta, d.end), end: d.end };
  return { start: d.start, end: Math.max(d.end + d.delta, d.start) };
}

export const GanttBoard = forwardRef<GanttHandle, Props>(function GanttBoard(props, ref) {
  const { allTasks, rows, zoom, hiddenColumns, collapsed, canManage } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [reorder, setReorder] = useState<Reorder | null>(null);

  const px = PX_PER_DAY[zoom];
  // Fit Task and PIC to the longest text of every task (not just visible rows, so widths don't jump on collapse).
  const fitted = useMemo(() => {
    let task = 0;
    let pic = 0;
    let remark = 0;
    for (const item of allTasks) {
      // indent + drag grip + expand toggle + name
      // Cancelled tasks show their reason on a second line, so that text needs room too.
      const nameW = Math.max(textWidth(item.name, 14, item.hasChildren ? 600 : 400), item.status === 'CANCELLED' ? textWidth(cancelReasonShort(item), 11) : 0);
      const badgeW = item.status === 'CANCELLED' ? 26 : 0;
      task = Math.max(task, item.level * 16 + (canManage ? 18 : 0) + 24 + nameW + badgeW);
      pic = Math.max(pic, textWidth(picNames(item)));
      const parts = remarkParts(item);
      remark = Math.max(remark, textWidth(parts.cancel, 12), textWidth(parts.remark, 12));
    }
    return {
      task: clampWidth('task', task + CELL_PADDING),
      pic: clampWidth('pic', pic + CELL_PADDING),
      remark: clampWidth('remark', remark + CELL_PADDING),
    };
  }, [allTasks, canManage]);
  // A width the user dragged wins (remembered in localStorage); otherwise text columns fit their content.
  const savedWidths = useGanttStore((s) => s.columnWidths);
  const setColumnWidth = useGanttStore((s) => s.setColumnWidth);
  const [resizing, setResizing] = useState<{ key: ColumnKey; width: number } | null>(null);
  // Width of the whole chart, measured so the columns can be fitted to the screen.
  const [boardWidth, setBoardWidth] = useState(0);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setBoardWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const compactActions = boardWidth > 0 && boardWidth < COMPACT_ACTIONS_BELOW;
  // Read-only viewers have no buttons in the action column, so it is left out for them.
  const hasActions = canManage || allTasks.some((task) => props.canUpdateProgress(task));
  const { columns, autoHidden } = useMemo(() => {
    let list = fullColumns
      .filter((c) => c.key === 'task' || !hiddenColumns.includes(c.key))
      .filter((c) => c.key !== 'action' || hasActions)
      .map((c) => {
        if (c.key === 'action' && compactActions) return { ...c, width: COMPACT_ACTION_WIDTH, auto: false };
        if (resizing?.key === c.key) return { ...c, width: resizing.width, auto: false };
        const saved = savedWidths[c.key];
        if (saved) return { ...c, width: saved, auto: false };
        const fit = c.key === 'task' || c.key === 'pic' || c.key === 'remark';
        return { ...c, width: fit ? fitted[c.key as 'task' | 'pic' | 'remark'] : c.width, auto: fit };
      });
    const dropped: ColumnKey[] = [];
    if (boardWidth > 0) {
      const budget = Math.max(240, boardWidth * gridShare(boardWidth));
      let total = list.reduce((sum, c) => sum + c.width, 0);
      const narrow = (key: ColumnKey) => {
        const c = list.find((x) => x.key === key && x.auto);
        if (!c || total <= budget) return;
        const cut = Math.min(c.width - FIT_LIMITS[key]!.min, total - budget);
        c.width -= cut;
        total -= cut;
      };
      const drop = (key: ColumnKey) => {
        const c = list.find((x) => x.key === key);
        if (!c || total <= budget) return;
        list = list.filter((x) => x !== c);
        total -= c.width;
        dropped.push(key);
      };
      // Narrow the auto-sized text columns first, drop the least-used columns, and only then squeeze
      // the task name (it carries the cancel reason too) before dropping more.
      narrow('remark');
      narrow('pic');
      DROP_ORDER.slice(0, 2).forEach(drop);
      narrow('task');
      DROP_ORDER.slice(2).forEach(drop);
      // Room left in the table's share goes to the task name (names, remarks and cancel reasons sit there).
      const task = list.find((x) => x.key === 'task' && x.auto);
      if (task && total < budget) task.width += Math.max(0, Math.min(FIT_LIMITS.task!.max - task.width, budget - total));
    }
    return { columns: list as Column[], autoHidden: dropped };
  }, [hiddenColumns, resizing, savedWidths, fitted, boardWidth, compactActions, hasActions]);
  // The "⋯" menu of one row on narrow screens, placed under its button.
  const [actionMenu, setActionMenu] = useState<{ task: Task; top?: number; bottom?: number; right: number } | null>(null);
  useEffect(() => {
    if (!actionMenu) return;
    const close = () => setActionMenu(null);
    const el = scrollRef.current;
    el?.addEventListener('scroll', close);
    window.addEventListener('resize', close);
    return () => {
      el?.removeEventListener('scroll', close);
      window.removeEventListener('resize', close);
    };
  }, [actionMenu]);
  const autoHiddenKey = autoHidden.join();
  const onAutoHiddenRef = useRef(props.onAutoHiddenChange);
  onAutoHiddenRef.current = props.onAutoHiddenChange;
  useEffect(() => onAutoHiddenRef.current?.(autoHiddenKey ? (autoHiddenKey.split(',') as ColumnKey[]) : []), [autoHiddenKey]);

  function startColumnResize(e: ReactPointerEvent, column: Column) {
    e.preventDefault();
    e.stopPropagation();
    const originX = e.clientX;
    const zoom = pageZoom();
    let width = column.width;
    document.body.style.cursor = 'col-resize';
    const onMove = (ev: PointerEvent) => {
      width = Math.round(Math.min(MAX_COL, Math.max(MIN_COL, column.width + (ev.clientX - originX) / zoom)));
      setResizing({ key: column.key, width });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.style.cursor = '';
      setResizing(null);
      if (width !== column.width) setColumnWidth(column.key, width);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
  const gridWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const range = useMemo(() => timelineRange(allTasks, zoom), [allTasks, zoom]);
  const header = useMemo(() => headerSegments(range.start, range.end, zoom), [range, zoom]);
  const holidayDays = useMemo(() => holidaysInRange(props.holidays, range.start, range.end), [props.holidays, range]);
  const timelineWidth = (range.end - range.start + 1) * px;
  const today = toDayNum(todayStr());
  const x = (day: number) => (day - range.start) * px;

  // Visible part of the timeline (x range), so month labels can sit in the middle of what is on screen.
  const [view, setView] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setView((v) => {
          const next = { left: el.scrollLeft, width: Math.max(0, el.clientWidth - gridWidth) };
          return v.left === next.left && v.width === next.width ? v : next;
        }),
      );
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [gridWidth]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });
  const bodyHeight = rows.length * ROW_HEIGHT;

  // Puts today in the middle of the visible part of the timeline.
  const scrollToToday = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const target = today >= range.start && today <= range.end ? today : range.start;
    const visibleTimeline = el.clientWidth - gridWidth;
    el.scrollLeft = Math.max(0, (target - range.start) * px + px / 2 - visibleTimeline / 2);
  }, [today, range, px, gridWidth]);

  useImperativeHandle(ref, () => ({ scrollToToday }), [scrollToToday]);

  // Center on today when the chart opens and whenever the zoom level changes.
  const centeredFor = useRef<string | null>(null);
  useEffect(() => {
    const key = `${zoom}:${gridWidth}`;
    if (centeredFor.current === key) return;
    centeredFor.current = key;
    scrollToToday();
  }, [zoom, gridWidth, scrollToToday]);

  // When an edit moves the project's first date, the timeline grows or shrinks on the left.
  // Shift the scroll position by the same amount so the bars stay where the user left them.
  const shownStart = useRef({ start: range.start, zoom });
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const prev = shownStart.current;
    if (el && prev.zoom === zoom && prev.start !== range.start) el.scrollLeft += (prev.start - range.start) * px;
    shownStart.current = { start: range.start, zoom };
  }, [range.start, zoom, px]);

  // --- drag & drop on Plan bars (leaf tasks only) ---
  // Listeners live on window so the drag keeps working when the pointer leaves the bar.
  const dragRef = useRef<Drag | null>(null);
  const pxRef = useRef(px);
  pxRef.current = px;
  const onDatesChangeRef = useRef(props.onDatesChange);
  onDatesChangeRef.current = props.onDatesChange;
  // Ends an in-flight drag without saving (set while dragging; used on unmount).
  const cancelDragRef = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelDragRef.current?.(), []);

  function startDrag(e: ReactPointerEvent, task: Task, mode: DragMode) {
    if (!canManage || task.hasChildren || task.status === 'CANCELLED' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const zoom = pageZoom();
    const initial: Drag = { taskId: task.id, mode, originX: e.clientX, start: toDayNum(task.planStart), end: toDayNum(task.planEnd), delta: 0 };
    dragRef.current = initial;
    setDrag(initial);
    document.body.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const delta = Math.round((ev.clientX - current.originX) / zoom / pxRef.current);
      if (delta !== current.delta) {
        dragRef.current = { ...current, delta };
        setDrag(dragRef.current);
      }
    };
    const finish = (commit: boolean) => {
      cancelDragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!commit || !current) return;
      const { start, end } = dragDates(current);
      if (start !== current.start || end !== current.end) {
        onDatesChangeRef.current(task, fromDayNum(start), fromDayNum(end));
      }
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    cancelDragRef.current = onCancel;
  }

  // --- drag rows by their handle to reorder tasks among their siblings ---
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const onReorderRef = useRef(props.onReorder);
  onReorderRef.current = props.onReorder;

  function startReorder(e: ReactPointerEvent, task: Task) {
    if (!canManage || !props.canReorder || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = scrollRef.current!;
    const siblings = allTasks.filter((x) => x.parentId === task.parentId);
    const from = siblings.findIndex((x) => x.id === task.id);
    const others = siblings.filter((x) => x.id !== task.id);

    // Each other sibling occupies its own row plus the visible rows of its sub-tasks (a "block").
    const blocks = () => {
      const list = rowsRef.current;
      const indexOf = new Map(list.map((r, i) => [r.task.id, i]));
      return others.map((s) => {
        const first = indexOf.get(s.id) ?? 0;
        let last = first;
        while (last + 1 < list.length && list[last + 1].task.level > s.level) last++;
        return { first, last };
      });
    };
    const zoom = pageZoom();
    const locate = (clientY: number): Reorder => {
      // Pointer and box positions are on-screen pixels; scrollTop and rows are layout pixels.
      const y = (clientY - el.getBoundingClientRect().top) / zoom + el.scrollTop - HEADER_HEIGHT;
      const b = blocks();
      // Drop before the first sibling whose block centre is below the pointer.
      let target = b.findIndex((block) => ((block.first + block.last + 1) / 2) * ROW_HEIGHT > y);
      if (target === -1) target = b.length;
      const lineRow = target < b.length ? b[target].first : b.length ? b[b.length - 1].last + 1 : 0;
      return { taskId: task.id, from, target, lineTop: HEADER_HEIGHT + lineRow * ROW_HEIGHT };
    };

    let current = locate(e.clientY);
    setReorder(current);
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
    const onMove = (ev: PointerEvent) => {
      // Scroll the chart when the pointer is held near its top or bottom edge.
      const rect = el.getBoundingClientRect();
      if (ev.clientY < rect.top + HEADER_HEIGHT + 24) el.scrollTop -= 16;
      else if (ev.clientY > rect.bottom - 24) el.scrollTop += 16;
      current = locate(ev.clientY);
      setReorder(current);
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setReorder(null);
      if (commit && current.target !== from) onReorderRef.current(task, current.target);
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && finish(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
  }

  // Weekend shading: Monday-aligned 7-day stripes (only meaningful when days are wide enough), and
  // only for projects where weekends are days off.
  const weekendBackground =
    zoom === 'month' || !props.excludeWeekends
      ? undefined
      : `repeating-linear-gradient(90deg, transparent 0, transparent ${5 * px}px, rgb(248 250 252) ${5 * px}px, rgb(248 250 252) ${7 * px}px)`;
  const weekendOffset = ((range.start % 7) + 7 + 3) % 7; // day 0 (1970-01-01) was a Thursday

  function columnHeader(key: ColumnKey): ReactNode {
    if (key === 'plan' || key === 'actual') {
      return (
        <span className="flex flex-col leading-tight">
          <span className="flex items-center gap-1">
            <span className={key === 'plan' ? 'h-2.5 w-2.5 rounded-full border border-sky-400 bg-sky-100' : 'h-2.5 w-2.5 rounded-full bg-gradient-to-r from-blue-400 to-indigo-500'} />
            {t(`col.${key}` as const)}
          </span>
          <span className="text-[10px] font-normal text-slate-400 normal-case">{t('startEnd')}</span>
        </span>
      );
    }
    if (key === 'action' && compactActions) return '';
    return t(`col.${key}` as const);
  }

  const shownColumns = new Set(columns.map((c) => c.key));
  /** Second line under a task name when the Sub-tasks column is not on screen: what that column would show. */
  function nameNote(task: Task): ReactNode {
    if (shownColumns.has('subs')) return null;
    if (task.hasChildren) return task.subTasks ? <SubChips counts={task.subTasks} small /> : null;
    if (task.status === 'CANCELLED') return null; // the cancel reason is shown under the name already
    return <span className={`line-clamp-2 text-[11px] [overflow-wrap:anywhere] ${autoTone(task)}`}>{leafStatusText(task)}</span>;
  }

  function renderCell(column: Column, row: GanttRow): ReactNode {
    const { task } = row;
    const cancelled = task.status === 'CANCELLED';
    const struck = isStruck(task);
    switch (column.key) {
      case 'no':
        return <span className="text-slate-500">{task.wbs}</span>;
      case 'task':
        return (
          <div className="flex min-w-0 items-center" style={{ paddingLeft: task.level * 16 }}>
            {canManage && (
              <span
                className={`mr-0.5 flex h-6 w-4 shrink-0 touch-none items-center justify-center rounded text-slate-400 ${
                  props.canReorder ? 'cursor-grab opacity-0 hover:bg-slate-200 hover:text-slate-700 group-hover:opacity-100' : 'cursor-not-allowed opacity-0 group-hover:opacity-40'
                }`}
                title={props.canReorder ? t('reorderHint') : t('reorderFiltered')}
                aria-hidden
                onPointerDown={(e) => startReorder(e, task)}
              >
                <Icon name="grip" className="h-4 w-4 stroke-[3]" />
              </span>
            )}
            {task.hasChildren ? (
              <button
                onClick={() => props.onToggle(task.id)}
                className="mr-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-200"
                aria-label={collapsed.includes(task.id) ? t('expand') : t('collapse')}
              >
                {collapsed.includes(task.id) ? '▸' : '▾'}
              </button>
            ) : (
              <span className="mr-1 w-5 shrink-0" />
            )}
            {struck ? (
              // Cancelled work always shows why under its name, even when the Remark column does not fit.
              <span className="min-w-0 leading-tight" title={cancelTitle(task)}>
                <span className={`block truncate text-stone-500 line-through decoration-stone-400 ${task.hasChildren ? 'font-semibold' : ''}`}>{task.name}</span>
                <span className="line-clamp-2 [overflow-wrap:anywhere] text-[11px] text-rose-700">{cancelReasonShort(task)}</span>
              </span>
            ) : nameNote(task) ? (
              // When the Sub-tasks / Remark column is left out (narrow screens), its summary goes under the name.
              <span className="min-w-0 leading-tight" title={task.name}>
                <span className={`block truncate ${task.hasChildren ? 'font-semibold' : ''}`}>{task.name}</span>
                {nameNote(task)}
              </span>
            ) : (
              <span className={`${CLAMP_2} ${task.hasChildren ? 'font-semibold' : ''}`} title={task.name}>
                {task.name}
              </span>
            )}
            {struck && (
              // A short mark, so the struck-through name keeps the room it needs; the tooltip says who, when and why.
              <span
                className="ml-1.5 shrink-0 rounded bg-stone-200 px-1 py-0.5 text-[11px] font-semibold leading-none text-stone-700"
                title={cancelTitle(task)}
                aria-label={t('cancel.badge')}
              >
                ⊘
              </span>
            )}
          </div>
        );
      case 'pic':
        return (
          <span className={CLAMP_2} title={task.assignees.map((a) => `${a.name} (${a.departments.map((d) => d.name).join(', ') || '-'})`).join('\n')}>
            {picNames(task) || <span className="text-slate-300">-</span>}
          </span>
        );
      case 'plan':
        return <DateRange start={task.planStart} end={task.planEnd} />;
      case 'actual':
        if (cancelled && task.actualStart && !task.actualEnd) {
          return (
            <span className="flex flex-col text-xs leading-tight tabular-nums">
              <span>{formatDate(task.actualStart)}</span>
              <span className="text-stone-500">{t('cancel.badge')}</span>
            </span>
          );
        }
        return task.actualStart ? (
          <DateRange start={task.actualStart} end={task.actualEnd} ongoing />
        ) : (
          <span className="text-xs text-slate-300">{t('notStartedShort')}</span>
        );
      case 'slip':
        return <SlipBadge days={task.slipDays} />;
      case 'wd':
        return task.workingDays;
      case 'subs':
        // Parents: how many direct sub-tasks are in each status. Lowest-level tasks: their own status.
        if (task.hasChildren) return task.subTasks ? <SubChips counts={task.subTasks} /> : <span className="text-slate-300">-</span>;
        return <span className={`${CLAMP_2} text-xs font-medium ${autoTone(task)}`}>{leafStatusText(task)}</span>;
      case 'progress': {
        const status = displayStatus(task);
        return (
          <div className="flex w-full items-center gap-2">
            <div className={`h-1.5 flex-1 overflow-hidden rounded-full ${statusMeta[status].track}`}>
              <div className={`bar-smooth h-full rounded-full ${statusMeta[status].fill}`} style={{ width: `${task.progress}%` }} />
            </div>
            <span className="w-8 text-right text-xs tabular-nums">{task.progress}%</span>
          </div>
        );
      }
      case 'remark': {
        const parts = remarkParts(task);
        const files = <AttachmentsButton task={task} canAttach={canManage || props.canUpdateProgress(task)} canManage={canManage} />;
        if (!parts.cancel && !parts.remark) return task.attachmentCount ? files : <span className="text-slate-300">-</span>;
        return (
          <span className="flex min-w-0 items-start gap-1">
            <span className={`${CLAMP_2} min-w-0 flex-1 text-xs`} title={[parts.cancel, parts.remark].filter(Boolean).join('\n')}>
              {parts.cancel && <span className="font-medium text-rose-700">{parts.cancel}{parts.remark ? ' · ' : ''}</span>}
              <LinkifiedText className="text-slate-600" text={parts.remark ?? ''} />
            </span>
            {files}
          </span>
        );
      }
      case 'action': {
        const actions = rowActions(task);
        if (compactActions) {
          if (!actions.length) return null;
          return (
            <button
              className="flex h-8 w-8 items-center justify-center rounded-md text-lg leading-none text-slate-600 hover:bg-slate-200 active:bg-slate-200"
              aria-label={t('actions.menu')}
              title={t('actions.menu')}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const zoom = pageZoom();
                const right = window.innerWidth / zoom - rect.right / zoom;
                // Open upwards near the bottom of the screen so the whole menu stays visible.
                const above = rect.bottom + 300 > window.innerHeight;
                setActionMenu(above ? { task, bottom: (window.innerHeight - rect.top) / zoom + 4, right } : { task, top: rect.bottom / zoom + 4, right });
              }}
            >
              ⋯
            </button>
          );
        }
        return (
          <div className="flex items-center justify-center gap-0.5">
            {canManage && canAddChild(task) && <IconButton title={t('addSubtask')} onClick={() => props.onAddChild(task)}>＋</IconButton>}
            {(canManage || props.canUpdateProgress(task)) && <IconButton title={t('edit')} onClick={() => props.onEdit(task)}>✎</IconButton>}
            {(canManage || props.canUpdateProgress(task)) && task.status !== 'DONE' && !cancelled && (
              <IconButton title={t('completeTask')} onClick={() => props.onComplete(task)} tone="green">✓</IconButton>
            )}
            {canManage && task.status !== 'DONE' && !cancelled && (
              <IconButton title={t('cancel.action')} onClick={() => props.onCancelTask(task)} tone="amber">⊘</IconButton>
            )}
            {canManage && cancelled && (
              <IconButton title={t('cancel.restore')} onClick={() => props.onRestoreTask(task)} tone="green">↺</IconButton>
            )}
            {canManage && <IconButton title={t('delete')} onClick={() => props.onDelete(task)} tone="red">✕</IconButton>}
          </div>
        );
      }
    }
  }

  /** What a row offers, in the same order as the buttons; used by the "⋯" menu on narrow screens. */
  function rowActions(task: Task) {
    const cancelled = task.status === 'CANCELLED';
    const canEdit = canManage || props.canUpdateProgress(task);
    const list: { label: string; icon: string; tone?: string; run: () => void }[] = [];
    if (canEdit) list.push({ label: t('edit'), icon: '✎', run: () => props.onEdit(task) });
    if (canManage && canAddChild(task)) list.push({ label: t('addSubtask'), icon: '＋', run: () => props.onAddChild(task) });
    if (canEdit && task.status !== 'DONE' && !cancelled) list.push({ label: t('completeTask'), icon: '✓', tone: 'text-green-700', run: () => props.onComplete(task) });
    if (canManage && task.status !== 'DONE' && !cancelled) list.push({ label: t('cancel.action'), icon: '⊘', tone: 'text-amber-700', run: () => props.onCancelTask(task) });
    if (canManage && cancelled) list.push({ label: t('cancel.restore'), icon: '↺', tone: 'text-green-700', run: () => props.onRestoreTask(task) });
    if (canManage) list.push({ label: t('delete'), icon: '✕', tone: 'text-red-600', run: () => props.onDelete(task) });
    return list;
  }

  function renderBars(task: Task) {
    const preview = drag?.taskId === task.id ? dragDates(drag) : null;
    const planStart = preview?.start ?? toDayNum(task.planStart);
    const planEnd = preview?.end ?? toDayNum(task.planEnd);
    // Re-evaluated against the dragged plan so the colour changes while the bar moves.
    const status = displayStatus(task, fromDayNum(planEnd));
    const cancelled = task.status === 'CANCELLED';
    const draggable = canManage && !task.hasChildren && !cancelled;
    const planWidth = (planEnd - planStart + 1) * px;

    const actualStart = task.actualStart ? toDayNum(task.actualStart) : null;
    // Unfinished work runs to today; cancelled work stopped on the day it was cancelled.
    const stoppedOn = cancelled && task.cancelledAt ? toDayNum(appDateOf(task.cancelledAt)) : today;
    const actualEnd = task.actualEnd ? toDayNum(task.actualEnd) : actualStart !== null ? Math.max(stoppedOn, actualStart) : null;
    const rightEdge = Math.max(planEnd, actualEnd ?? planEnd);

    const planTitle = t('planTooltip', { from: formatDate(fromDayNum(planStart)), to: formatDate(fromDayNum(planEnd)) });

    return (
      <>
        {/* Plan bar: outlined. Parent tasks use a dark summary bar. */}
        <BarLabel left={x(planStart)} top={PLAN_TOP} text="P" className="text-sky-600" />
        <div
          className={`group/bar absolute ${
            cancelled
              ? `${task.hasChildren ? 'rounded-sm' : 'rounded-full'} bg-hatch-cancel border border-stone-400 opacity-80`
              : task.hasChildren
                ? 'rounded-sm bg-gradient-to-r from-slate-600 to-slate-700 shadow-sm'
                : 'rounded-full border border-sky-400 bg-sky-100 transition-colors hover:bg-sky-200'
          } ${draggable ? 'cursor-grab touch-none' : ''} ${preview ? 'ring-2 ring-sky-500 ring-offset-1' : ''}`}
          style={{ left: x(planStart), width: planWidth, top: PLAN_TOP, height: BAR_HEIGHT }}
          title={cancelled ? `${planTitle}\n${cancelTitle(task)}` : draggable ? `${planTitle}\n${t('dragHint')}` : planTitle}
          onPointerDown={(e) => startDrag(e, task, 'move')}
        >
          {task.hasChildren && !cancelled && <SummaryEnds />}
          {/* Bars too short for handles (Week/Month zoom) can only be moved; zoom in to resize them. */}
          {draggable && planWidth >= MIN_RESIZE_WIDTH && (
            <>
              <ResizeHandle side="left" onPointerDown={(e) => startDrag(e, task, 'start')} />
              <ResizeHandle side="right" onPointerDown={(e) => startDrag(e, task, 'end')} />
            </>
          )}
        </div>
        {preview && (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded bg-slate-900 px-2 py-0.5 text-[11px] text-white shadow"
            style={{ left: x(planStart), top: PLAN_TOP - 22 < 0 ? ACTUAL_TOP + BAR_HEIGHT + 2 : PLAN_TOP - 22 }}
          >
            {t('dragPreview', {
              from: formatDate(fromDayNum(planStart)),
              to: formatDate(fromDayNum(planEnd)),
              days: planEnd - planStart + 1,
            })}
          </div>
        )}

        {/* Baseline: thin line under the Plan bar showing where the plan was when the baseline was saved. */}
        {task.baselineStart && task.baselineEnd && (
          <div
            className="absolute rounded-full bg-violet-400/80"
            style={{
              left: x(toDayNum(task.baselineStart)),
              width: (toDayNum(task.baselineEnd) - toDayNum(task.baselineStart) + 1) * px,
              top: PLAN_TOP + BAR_HEIGHT + 2,
              height: 3,
            }}
            title={t('baseline.tooltip', { from: formatDate(task.baselineStart), to: formatDate(task.baselineEnd), slip: formatSlip(task.slipDays) })}
          />
        )}

        {/* Actual bar: solid, colored by status; unfinished work runs to today. */}
        {actualStart !== null && actualEnd !== null && (
          <>
            <BarLabel left={x(actualStart)} top={ACTUAL_TOP} text="A" className="text-slate-500" />
            <div
              className={`absolute overflow-hidden rounded-full shadow-sm ring-1 ring-black/5 ${statusMeta[status].track}`}
              style={{ left: x(actualStart), width: (actualEnd - actualStart + 1) * px, top: ACTUAL_TOP, height: BAR_HEIGHT }}
              title={t('actualTooltip', {
                from: formatDate(task.actualStart),
                to: task.actualEnd ? formatDate(task.actualEnd) : t('ongoing'),
                status: statusLabel(status),
              })}
            >
              {/* Open work is filled solid up to today so the time spent reads at a glance (the % is beside the bar);
                  cancelled work keeps its hatched progress part. */}
              <div className={`bar-smooth h-full rounded-full ${statusMeta[status].fill}`} style={{ width: cancelled ? `${Math.max(task.progress, 4)}%` : '100%' }} />
            </div>
          </>
        )}
        <span
          className={`pointer-events-none absolute whitespace-nowrap rounded-full px-1.5 text-[11px] font-semibold ring-1 ${
            cancelled ? 'bg-stone-100 text-stone-600 ring-stone-300' : 'bg-white/80 text-slate-600 ring-slate-200'
          }`}
          style={{ left: x(rightEdge) + px + 6, top: cancelled ? PLAN_TOP + 4 : ACTUAL_TOP - 3 }}
        >
          {cancelled ? `⊘ ${t('cancel.badge')} · ${task.progress}%` : `${task.progress}%`}
        </span>
      </>
    );
  }

  // A vertical line (and its date in the header) follows the mouse over the timeline, to read dates
  // off the chart. Moved directly on the DOM so the chart does not re-render on every mouse move.
  const hoverLineRef = useRef<HTMLDivElement>(null);
  const hoverLabelRef = useRef<HTMLDivElement>(null);
  function hideHoverLine() {
    if (hoverLineRef.current) hoverLineRef.current.style.display = 'none';
    if (hoverLabelRef.current) hoverLabelRef.current.style.display = 'none';
  }
  function moveHoverLine(e: ReactPointerEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    const line = hoverLineRef.current;
    const label = hoverLabelRef.current;
    if (!el || !line || !label || e.pointerType === 'touch') return;
    const localX = (e.clientX - e.currentTarget.getBoundingClientRect().left) / pageZoom();
    const tx = localX - gridWidth;
    // Over the sticky grid (or past the end) there is no date to show.
    if (localX < el.scrollLeft + gridWidth || tx < 0 || tx >= timelineWidth) return hideHoverLine();
    const day = range.start + Math.floor(tx / px);
    line.style.display = 'block';
    line.style.left = `${gridWidth + x(day) + px / 2}px`;
    label.style.display = 'block';
    label.style.left = `${x(day) + px / 2}px`;
    label.textContent = formatDate(fromDayNum(day));
  }

  return (
    <div ref={scrollRef} className="relative h-full animate-fade-in overflow-auto rounded-lg border border-slate-200 bg-white text-sm shadow-sm">
      <div
        className="relative"
        style={{ width: gridWidth + timelineWidth, height: HEADER_HEIGHT + bodyHeight }}
        onPointerMove={moveHoverLine}
        onPointerLeave={hideHoverLine}
      >
        {/* header */}
        <div className="sticky top-0 z-30 flex bg-slate-800 shadow-md" style={{ height: HEADER_HEIGHT }}>
          <div className="sticky left-0 z-10 flex border-r border-slate-700 bg-slate-800" style={{ width: gridWidth }}>
            {columns.map((c) => (
              <div
                key={c.key}
                className={`relative flex min-w-0 items-center px-2 text-xs font-semibold uppercase tracking-wide text-slate-100 ${c.align === 'center' ? 'justify-center' : c.align === 'right' ? 'justify-end' : ''}`}
                style={{ width: c.width }}
              >
                <div className="min-w-0 overflow-hidden">{columnHeader(c.key)}</div>
                {/* Drag to resize; double-click to go back to the automatic width. */}
                <span
                  className={`group/rs absolute -right-1.5 top-0 z-10 flex h-full w-3 cursor-col-resize touch-none justify-center ${resizing?.key === c.key ? 'is-active' : ''}`}
                  title={t('colResizeHint')}
                  onPointerDown={(e) => startColumnResize(e, c)}
                  onDoubleClick={() => setColumnWidth(c.key, null)}
                >
                  <span className={`my-2 w-0.5 rounded-full ${resizing?.key === c.key ? 'bg-sky-400' : 'bg-slate-600 group-hover/rs:bg-sky-400'}`} />
                </span>
              </div>
            ))}
          </div>
          <div className="relative bg-slate-800" style={{ width: timelineWidth }}>
            {header.top.map((s) => (
              <div
                key={`t${s.start}`}
                className="absolute top-0 h-6 overflow-hidden border-b border-l border-slate-600 text-xs font-semibold leading-6 text-white"
                style={{ left: x(s.start), width: s.days * px }}
              >
                <MonthLabel label={s.label} segLeft={x(s.start)} segWidth={s.days * px} view={view} />
              </div>
            ))}
            {header.bottom.map((s) => (
              <div
                key={`b${s.start}`}
                title={zoom === 'day' && holidayDays.has(s.start) ? holidayTitle(holidayDays.get(s.start)!) : undefined}
                className={`absolute top-6 flex h-6 items-center justify-center overflow-hidden border-l border-slate-600 text-[11px] ${
                  zoom === 'day' && s.start === today
                    ? 'rounded-t bg-amber-400 font-bold text-slate-900'
                    : zoom === 'day' && holidayDays.has(s.start)
                      ? 'bg-rose-500/80 font-semibold text-white'
                      : s.muted && props.excludeWeekends
                      ? 'bg-slate-700 text-slate-400'
                      : 'bg-slate-700/40 text-slate-200'
                }`}
                style={{ left: x(s.start), width: s.days * px }}
              >
                {s.label}
              </div>
            ))}
            <div
              ref={hoverLabelRef}
              className="pointer-events-none absolute bottom-0.5 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded bg-indigo-600 px-1.5 text-[11px] font-semibold leading-5 text-white shadow"
            />
          </div>
        </div>

        {/* timeline background: weekends + today */}
        <div
          className="absolute"
          style={{
            top: HEADER_HEIGHT,
            left: gridWidth,
            width: timelineWidth,
            height: bodyHeight,
            backgroundImage: weekendBackground,
            backgroundPositionX: -weekendOffset * px,
          }}
        >
          {/* Company holidays: a tinted column per day (hover shows the holiday name). */}
          {[...holidayDays].map(([day, name]) => (
            <div
              key={`h${day}`}
              className="absolute inset-y-0 border-x border-rose-200/70 bg-rose-100/70"
              style={{ left: x(day), width: px }}
              title={holidayTitle(name)}
            />
          ))}
          {today >= range.start && today <= range.end && (
            <div className="today-pulse absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-amber-400/90" style={{ left: x(today) + px / 2 }} title={t('today')} />
          )}
        </div>

        {/* Mouse date line: above the bars, under the sticky grid and header. */}
        <div
          ref={hoverLineRef}
          className="pointer-events-none absolute z-10 hidden w-px -translate-x-1/2 border-l border-dashed border-indigo-500"
          style={{ top: HEADER_HEIGHT, height: bodyHeight }}
        />

        {reorder && (
          <div className="pointer-events-none absolute left-0 z-30" style={{ top: reorder.lineTop - 1, width: gridWidth + timelineWidth }}>
            <div className="sticky left-0 h-0.5 rounded-full bg-indigo-500 shadow-[0_0_0_2px_rgba(99,102,241,0.25)]" style={{ width: gridWidth }} />
          </div>
        )}

        {rows.length === 0 && (
          <div className="sticky left-0 p-8 text-center text-slate-400" style={{ width: gridWidth }}>
            {t('noMatchingTasks')}
          </div>
        )}

        {virtualizer.getVirtualItems().map((v) => {
          const row = rows[v.index];
          return (
            <div
              key={row.task.id}
              className={`group absolute left-0 flex border-b border-slate-100 hover:bg-sky-50/60 ${row.task.level === 0 ? 'bg-indigo-50/30' : ''} ${row.matched ? '' : 'text-slate-400'} ${
                reorder?.taskId === row.task.id ? 'opacity-50' : ''
              }`}
              style={{ top: HEADER_HEIGHT + v.start, height: ROW_HEIGHT, width: gridWidth + timelineWidth }}
            >
              <div
                className={`sticky left-0 z-20 flex border-r border-slate-200 group-hover:bg-sky-50 ${rowTint(row.task, v.index)}`}
                style={{ width: gridWidth }}
              >
                {columns.map((c) => (
                  <div
                    key={c.key}
                    className={`flex min-w-0 items-center overflow-hidden px-2 ${c.key === 'task' || c.key === 'pic' || c.key === 'remark' || c.key === 'subs' ? '' : 'whitespace-nowrap'} ${c.align === 'center' ? 'justify-center' : c.align === 'right' ? 'justify-end' : ''}`}
                    style={{ width: c.width }}
                  >
                    {renderCell(c, row)}
                  </div>
                ))}
              </div>
              <div className="relative" style={{ width: timelineWidth }}>
                {renderBars(row.task)}
              </div>
            </div>
          );
        })}
      </div>
      {actionMenu &&
        createPortal(
          <div className="fixed inset-0 z-50" onPointerDown={() => setActionMenu(null)}>
            <div
              role="menu"
              className="absolute min-w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-xl"
              style={{ top: actionMenu.top, bottom: actionMenu.bottom, right: actionMenu.right }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <p className="truncate border-b border-slate-100 px-3 pb-1.5 pt-1 text-xs text-slate-500">{actionMenu.task.name}</p>
              {rowActions(actionMenu.task).map((action) => (
                <button
                  key={action.label}
                  role="menuitem"
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 active:bg-slate-100 ${action.tone ?? 'text-slate-700'}`}
                  onClick={() => {
                    setActionMenu(null);
                    action.run();
                  }}
                >
                  <span className="w-4 text-center">{action.icon}</span>
                  {action.label}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
});

/** Background + left accent of a grid row: main topics stand out, leaf rows are zebra-striped. */
function rowTint(task: Task, index: number): string {
  if (task.level === 0 && task.hasChildren) return 'bg-indigo-50 shadow-[inset_3px_0_0_#6366f1]';
  if (task.hasChildren) return 'bg-slate-100 shadow-[inset_3px_0_0_#94a3b8]';
  // Must stay opaque: bars scroll underneath this sticky grid.
  return index % 2 ? 'bg-slate-50' : 'bg-white';
}

/** Sub-task count chips: colour per status. */
const SUB_CHIP: Record<(typeof SUB_COUNT_KEYS)[number], string> = {
  done: 'bg-emerald-100 text-emerald-800',
  doneLate: 'bg-amber-100 text-amber-800',
  delayed: 'bg-rose-100 text-rose-700',
  inProgress: 'bg-blue-100 text-blue-700',
  notStarted: 'bg-slate-100 text-slate-600',
  cancelled: 'bg-stone-200 text-stone-600',
  cancelledDeeper: 'border border-dashed border-stone-400 bg-white text-stone-500',
};
/**
 * Sub-task counts by status in words ("4 done", "5 in progress", "14 not started"), as small coloured
 * chips; zero counts left out. Up to two lines (rows are fixed height); the tooltip spells them all out.
 */
function SubChips({ counts, small }: { counts: NonNullable<Task['subTasks']>; small?: boolean }) {
  const shown = SUB_COUNT_KEYS.filter((key) => counts[key] > 0);
  return (
    <span
      className={`flex max-h-[30px] flex-wrap gap-0.5 overflow-hidden ${small ? 'mt-0.5' : ''}`}
      title={shown.map((key) => subCountText(key, counts[key])).join(', ')}
    >
      {shown.map((key) => (
        <span
          key={key}
          className={`shrink-0 whitespace-nowrap rounded px-1 font-medium tabular-nums ring-1 ring-inset ring-black/5 text-[10px] leading-[14px] ${SUB_CHIP[key]}`}
        >
          {subCountText(key, counts[key])}
        </span>
      ))}
    </span>
  );
}

/** Colour of the automatic remark: green done on time, amber done late, red late now, blue in progress, grey not started. */
function autoTone(task: Task): string {
  if (task.hasChildren) return 'text-slate-700';
  const status = displayStatus(task);
  if (status === 'IN_PROGRESS') return 'text-blue-700';
  if (status === 'NOT_STARTED') return 'text-slate-500';
  return status === 'DONE' ? 'text-emerald-700' : status === 'DONE_LATE' ? 'text-amber-700' : status === 'DONE_PARTIAL' ? 'text-teal-700' : 'text-rose-700';
}

/** Downward ticks on both ends of a parent's summary bar (classic Gantt "bracket"). */
function SummaryEnds() {
  const tick = 'absolute -bottom-1 h-0 w-0 border-x-[5px] border-t-[5px] border-x-transparent border-t-slate-700';
  return (
    <>
      <span className={`${tick} left-0`} />
      <span className={`${tick} right-0`} />
    </>
  );
}

function SlipBadge({ days }: { days: number | null }) {
  if (days === null) return <span className="text-slate-300">-</span>;
  if (days === 0) return <span className="text-xs text-slate-400">0</span>;
  return (
    <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${days > 0 ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
      {formatSlip(days)}
    </span>
  );
}

function DateRange({ start, end, ongoing }: { start: string; end: string | null; ongoing?: boolean }) {
  return (
    <span className="flex flex-col text-xs leading-tight tabular-nums">
      <span>{formatDate(start)}</span>
      <span className="text-slate-500">{end ? formatDate(end) : ongoing ? t('ongoing') : '-'}</span>
    </span>
  );
}

function BarLabel({ left, top, text, className }: { left: number; top: number; text: string; className: string }) {
  return (
    <span
      className={`pointer-events-none absolute w-3 text-right text-[10px] font-bold leading-none ${className}`}
      style={{ left: left - 14, top: top + 1 }}
      aria-hidden
    >
      {text}
    </span>
  );
}

/** Narrower Plan bars than this get no resize handles, so the whole bar stays movable. */
const MIN_RESIZE_WIDTH = 28;

/** Wide, visible grab zone on each end of a Plan bar for changing its duration. */
function ResizeHandle({ side, onPointerDown }: { side: 'left' | 'right'; onPointerDown: (e: ReactPointerEvent) => void }) {
  return (
    <span
      className={`absolute -inset-y-1 z-10 flex w-3 cursor-ew-resize touch-none items-center justify-center ${side === 'left' ? '-left-1.5' : '-right-1.5'}`}
      onPointerDown={onPointerDown}
      title={t('resizeHint')}
    >
      <span className="h-full w-1 rounded-full bg-sky-600 opacity-0 transition-opacity group-hover/bar:opacity-100" />
    </span>
  );
}

const holidayTitle = (name: string) => (name ? `${t('holiday')}: ${name}` : t('holiday'));

/** Hover text of a cancelled task: who cancelled it, when, and why. */
function cancelTitle(task: Task) {
  return t('cancel.tooltip', {
    by: task.cancelledBy ?? '-',
    date: formatDateTime(task.cancelledAt),
    reason: cancelReasonText(task),
  });
}

/** New work fits under any open task, and under a parent that is only cancelled because all its sub-tasks are. */
const canAddChild = (task: Task) => task.status !== 'CANCELLED' || (task.hasChildren && !task.cancelledAt);

function IconButton({ children, title, onClick, tone }: { children: ReactNode; title: string; onClick: () => void; tone?: 'green' | 'red' | 'amber' }) {
  const color =
    tone === 'green'
      ? 'hover:bg-green-100 hover:text-green-700'
      : tone === 'red'
        ? 'hover:bg-red-100 hover:text-red-700'
        : tone === 'amber'
          ? 'hover:bg-amber-100 hover:text-amber-700'
          : 'hover:bg-slate-200 hover:text-slate-800';
  return (
    <button title={title} aria-label={title} onClick={onClick} className={`flex h-6 w-6 items-center justify-center rounded text-slate-500 ${color}`}>
      {children}
    </button>
  );
}

/**
 * Month/year label centred on the part of its month that is on screen, so it stays in the
 * middle while scrolling and never hides under the task columns.
 */
function MonthLabel({ label, segLeft, segWidth, view }: { label: string; segLeft: number; segWidth: number; view: { left: number; width: number } }) {
  const visStart = Math.max(segLeft, view.left);
  const visEnd = view.width > 0 ? Math.min(segLeft + segWidth, view.left + view.width) : segLeft + segWidth;
  // Off screen: fall back to the month's own centre.
  const centre = visEnd > visStart ? (visStart + visEnd) / 2 : segLeft + segWidth / 2;
  // Keep the whole label inside its month (narrow months just centre it).
  const half = Math.min(segWidth, textWidth(label, 12, 600) + 12) / 2;
  const left = Math.min(Math.max(centre - segLeft, half), segWidth - half);
  return (
    <span className="absolute top-0 max-w-full -translate-x-1/2 truncate whitespace-nowrap px-1.5" style={{ left }}>
      {label}
    </span>
  );
}
