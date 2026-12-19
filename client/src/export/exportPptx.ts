import { currentActualPct } from '../lib/projectHealth';
import PptxGenJS from 'pptxgenjs';
import type { ProjectDetail, Task } from '../api/projects';
import { addMonths, dayDate, startOfMonth, toDayNum, todayStr } from '../lib/dates';
import { formatDate } from '../lib/format';
import { locale, t } from '../lib/i18n';
import { displayStatus, isStruck, statusLabel, statusMeta, type DisplayStatus } from '../lib/taskStatus';
import { addMilestonePlanSlide, addMilestoneSlide } from './exportMilestonePptx';
import { addCancelledSlides } from './pptCancelled';
import { fitFontSize } from './pptText';

const FONT = 'Tahoma'; // ships with Windows/Office and renders Thai
const ROWS_PER_SLIDE = 20;
const SLIDE_W = 13.33;

// Layout of the Gantt slides, in inches.
const GRID = { x: 0.3, no: 0.55, task: 3.3, progress: 0.65 };
const TIMELINE_X = GRID.x + GRID.no + GRID.task + GRID.progress + 0.1;
const TIMELINE_W = SLIDE_W - TIMELINE_X - 0.3;
const HEADER_Y = 0.95;
const ROW_Y = HEADER_Y + 0.32;
const ROW_H = 0.27;

/**
 * The project's PowerPoint report with native, editable shapes: an overview slide, the two
 * milestone slides (swimlane and milestone plan), the Gantt chart (Plan and Actual bars per task)
 * over as many slides as the task count needs, then the cancelled work.
 */
export async function exportPptx(project: ProjectDetail, tasks: Task[], fileName: string) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = fileName;

  addOverviewSlide(pptx, project, tasks);
  addMilestoneSlide(pptx, { project, tasks });
  addMilestonePlanSlide(pptx, { project, tasks });

  const range = timelineRange(tasks);
  const pages = Math.max(1, Math.ceil(tasks.length / ROWS_PER_SLIDE));
  for (let page = 0; page < pages; page++) {
    addGanttSlide(pptx, project, tasks.slice(page * ROWS_PER_SLIDE, (page + 1) * ROWS_PER_SLIDE), range, page + 1, pages);
  }
  addCancelledSlides(pptx, [{ project, tasks }], project.name);

  await pptx.writeFile({ fileName: `${fileName.replace(/[\\/:*?"<>|]+/g, '_')}.pptx` });
}

function addOverviewSlide(pptx: PptxGenJS, project: ProjectDetail, tasks: Task[]) {
  const slide = pptx.addSlide();
  const leaves = tasks.filter((x) => !x.hasChildren);
  const count = (s: DisplayStatus) => leaves.filter((x) => displayStatus(x) === s).length;
  // Cancelled work is shown on its own and left out of the total and the overall progress.
  const roots = tasks.filter((x) => x.parentId === null && x.status !== 'CANCELLED');
  const progress = Math.round(currentActualPct(tasks));
  const planStart = roots.map((x) => x.planStart).sort()[0];
  const planEnd = roots.map((x) => x.planEnd).sort().at(-1);

  slide.addText(t('pptSummary'), { x: 0.5, y: 0.35, w: 12, h: 0.4, fontFace: FONT, fontSize: 14, color: '2563EB', bold: true });
  slide.addText(project.name, { x: 0.5, y: 0.75, w: 12.3, h: 0.7, fontFace: FONT, fontSize: 30, bold: true, color: '0F172A' });
  if (project.description) {
    slide.addText(project.description, { x: 0.5, y: 1.45, w: 12.3, h: 0.8, fontFace: FONT, fontSize: 14, color: '475569', valign: 'top' });
  }
  slide.addText(`${t('planPeriod')}: ${formatDate(planStart)} - ${formatDate(planEnd)}`, {
    x: 0.5, y: 2.3, w: 12, h: 0.35, fontFace: FONT, fontSize: 13, color: '334155',
  });
  const assignees = project.assignees.map((a) => (a.departments.length ? `${a.name} (${a.departments.map((d) => d.name).join(', ')})` : a.name));
  slide.addText(`${t('assignees')} ${assignees.join(', ') || '-'}`, {
    x: 0.5, y: 2.65, w: 12.3, h: 0.5, fontFace: FONT, fontSize: 13, color: '334155', valign: 'top',
  });

  // Overall progress bar
  slide.addText(t('overallProgress'), { x: 0.5, y: 3.4, w: 4, h: 0.35, fontFace: FONT, fontSize: 14, bold: true, color: '0F172A' });
  slide.addShape('rect', { x: 0.5, y: 3.8, w: 10, h: 0.35, fill: { color: 'E2E8F0' }, line: { type: 'none' } });
  if (progress > 0) slide.addShape('rect', { x: 0.5, y: 3.8, w: (10 * progress) / 100, h: 0.35, fill: { color: progress >= 100 ? '22C55E' : '3B82F6' }, line: { type: 'none' } });
  slide.addText(`${progress}%`, { x: 10.6, y: 3.75, w: 1.5, h: 0.45, fontFace: FONT, fontSize: 20, bold: true, color: '0F172A' });

  const stats: { label: string; value: number; color: string }[] = [
    { label: t('totalTasks'), value: leaves.length - count('CANCELLED'), color: '0F172A' },
    { label: t('doneTasks'), value: count('DONE') + count('DONE_LATE'), color: statusMeta.DONE.hex },
    { label: t('inProgressTasks'), value: count('IN_PROGRESS'), color: statusMeta.IN_PROGRESS.hex },
    { label: t('delayedTasks'), value: count('DELAYED'), color: statusMeta.DELAYED.hex },
    { label: t('notStartedTasks'), value: count('NOT_STARTED'), color: '64748B' },
    ...(count('CANCELLED') ? [{ label: t('cancelledTasks'), value: count('CANCELLED'), color: statusMeta.CANCELLED.hex }] : []),
  ];
  const step = stats.length > 5 ? 2.1 : 2.5;
  stats.forEach((s, i) => {
    const x = 0.5 + i * step;
    slide.addShape('roundRect', { x, y: 4.6, w: step - 0.2, h: 1.3, fill: { color: 'F8FAFC' }, line: { color: 'E2E8F0', width: 1 }, rectRadius: 0.08 });
    slide.addText(String(s.value), { x, y: 4.7, w: step - 0.2, h: 0.7, align: 'center', fontFace: FONT, fontSize: 30, bold: true, color: s.color });
    slide.addText(s.label, { x, y: 5.4, w: step - 0.2, h: 0.4, align: 'center', fontFace: FONT, fontSize: 12, color: '475569' });
  });

  slide.addText(t('pptGeneratedAt', { date: new Date().toLocaleString(locale()) }), {
    x: 0.5, y: 6.9, w: 12, h: 0.3, fontFace: FONT, fontSize: 10, color: '94A3B8',
  });
}

function timelineRange(tasks: Task[]) {
  const today = toDayNum(todayStr());
  let min = Infinity;
  let max = -Infinity;
  for (const x of tasks) {
    min = Math.min(min, toDayNum(x.planStart), x.actualStart ? toDayNum(x.actualStart) : Infinity);
    max = Math.max(max, toDayNum(x.planEnd), x.actualEnd ? toDayNum(x.actualEnd) : -Infinity);
  }
  // Unfinished actual bars run to today, so the timeline must reach it.
  if (tasks.some((x) => x.actualStart && !x.actualEnd)) max = Math.max(max, today);
  if (!Number.isFinite(min)) min = max = today;
  const start = startOfMonth(min);
  const end = addMonths(startOfMonth(max), 1) - 1;
  return { start, end };
}

function addGanttSlide(
  pptx: PptxGenJS,
  project: ProjectDetail,
  rows: Task[],
  range: { start: number; end: number },
  page: number,
  pages: number,
) {
  const slide = pptx.addSlide();
  const totalDays = range.end - range.start + 1;
  const dayW = TIMELINE_W / totalDays;
  const xOf = (day: number) => TIMELINE_X + (day - range.start) * dayW;
  const bodyH = rows.length * ROW_H;

  slide.addText(`${project.name} · ${t('pptGantt', { page, pages })}`, {
    x: 0.3, y: 0.25, w: 12.7, h: 0.45, fontFace: FONT, fontSize: 18, bold: true, color: '0F172A',
  });

  // Column headers
  const headerStyle = { fontFace: FONT, fontSize: 9, bold: true, color: '475569', valign: 'middle' as const };
  slide.addText(t('col.no'), { x: GRID.x, y: HEADER_Y, w: GRID.no, h: 0.3, ...headerStyle });
  slide.addText(t('col.task'), { x: GRID.x + GRID.no, y: HEADER_Y, w: GRID.task, h: 0.3, ...headerStyle });
  slide.addText('%', { x: GRID.x + GRID.no + GRID.task, y: HEADER_Y, w: GRID.progress, h: 0.3, align: 'right', ...headerStyle });

  // Month header and grid lines
  const monthFmt = new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
  for (let m = range.start; m <= range.end; m = addMonths(m, 1)) {
    const next = Math.min(addMonths(m, 1), range.end + 1);
    const w = (next - m) * dayW;
    slide.addShape('rect', { x: xOf(m), y: HEADER_Y, w, h: 0.3, fill: { color: 'F1F5F9' }, line: { color: 'CBD5E1', width: 0.5 } });
    if (w > 0.35) slide.addText(monthFmt.format(dayDate(m)), { x: xOf(m), y: HEADER_Y, w, h: 0.3, align: 'center', fontFace: FONT, fontSize: 8, color: '475569' });
    slide.addShape('line', { x: xOf(m), y: ROW_Y, w: 0, h: bodyH, line: { color: 'E2E8F0', width: 0.5 } });
  }

  rows.forEach((task, i) => {
    const y = ROW_Y + i * ROW_H;
    if (i % 2 === 1) slide.addShape('rect', { x: GRID.x, y, w: SLIDE_W - 0.6, h: ROW_H, fill: { color: 'F8FAFC' }, line: { type: 'none' } });
    const cancelled = task.status === 'CANCELLED';
    const textStyle = { fontFace: FONT, fontSize: 8, valign: 'middle' as const, color: cancelled ? '78716C' : '1E293B', bold: task.hasChildren };
    slide.addText(task.wbs, { x: GRID.x, y, w: GRID.no, h: ROW_H, ...textStyle, color: '64748B' });
    // Full name: one line when it fits, else smaller on up to two lines (never cut with …).
    const nameW = GRID.task - task.level * 0.15;
    const name = cancelled ? `${task.name} (${t('cancel.badge')})` : task.name;
    const nameSize = fitFontSize([{ text: name, bold: task.hasChildren }], nameW - 0.1, ROW_H - 0.02, 8, 5);
    slide.addText(name, {
      x: GRID.x + GRID.no + task.level * 0.15, y, w: nameW, h: ROW_H, ...textStyle, fontSize: nameSize, strike: isStruck(task) ? 'sngStrike' : undefined,
    });
    slide.addText(`${task.progress}%`, { x: GRID.x + GRID.no + GRID.task, y, w: GRID.progress, h: ROW_H, align: 'right', ...textStyle });

    const planStart = toDayNum(task.planStart);
    const planEnd = toDayNum(task.planEnd);
    slide.addShape('rect', {
      x: xOf(planStart), y: y + 0.04, w: Math.max(0.03, (planEnd - planStart + 1) * dayW), h: 0.09,
      fill: { color: cancelled ? statusMeta.CANCELLED.lightHex : task.hasChildren ? '475569' : 'E0F2FE' },
      line: cancelled ? { color: statusMeta.CANCELLED.hex, width: 0.75, dashType: 'dash' } : task.hasChildren ? { type: 'none' } : { color: '38BDF8', width: 0.75 },
    });
    if (task.actualStart) {
      const status = displayStatus(task);
      const aStart = toDayNum(task.actualStart);
      const aEnd = task.actualEnd ? toDayNum(task.actualEnd) : Math.max(aStart, toDayNum(todayStr()));
      slide.addShape('rect', {
        x: xOf(aStart), y: y + 0.15, w: Math.max(0.03, (aEnd - aStart + 1) * dayW), h: 0.09,
        fill: { color: statusMeta[status].hex }, line: { type: 'none' },
      });
    }
  });

  const today = toDayNum(todayStr());
  if (today >= range.start && today <= range.end) {
    slide.addShape('line', { x: xOf(today), y: HEADER_Y, w: 0, h: 0.32 + bodyH, line: { color: 'F59E0B', width: 1.25 } });
  }

  // Legend
  const legend: { label: string; color: string; outline?: string }[] = [
    { label: t('plan'), color: 'E0F2FE', outline: '38BDF8' },
    ...(['DONE', 'DONE_LATE', 'DONE_PARTIAL', 'IN_PROGRESS', 'DELAYED', 'NOT_STARTED', 'CANCELLED'] as DisplayStatus[]).map((s) => ({
      label: t('actualWithStatus', { status: statusLabel(s) }),
      color: statusMeta[s].hex,
    })),
  ];
  // Spread across the slide width so every item fits, however many statuses there are.
  const step = (SLIDE_W - 0.6) / legend.length;
  legend.forEach((l, i) => {
    const x = 0.3 + i * step;
    slide.addShape('rect', { x, y: 7.08, w: 0.3, h: 0.1, fill: { color: l.color }, line: l.outline ? { color: l.outline, width: 0.75 } : { type: 'none' } });
    slide.addText(l.label, { x: x + 0.35, y: 6.98, w: step - 0.4, h: 0.3, fontFace: FONT, fontSize: 8, color: '475569', fit: 'shrink' });
  });
}
