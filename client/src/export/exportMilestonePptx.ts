import { currentActualPct } from '../lib/projectHealth';
import PptxGenJS from 'pptxgenjs';
import { projectStatusLabel, type ProjectDetail, type Task } from '../api/projects';
import { addMonths, dayDate, startOfMonth, toDayNum, todayStr } from '../lib/dates';
import { milestonePoints, stackLabels } from '../lib/milestones';
import { formatDate, formatSlip } from '../lib/format';
import { locale, t } from '../lib/i18n';
import { autoRemarks, cancelReasonText, displayStatus, isStruck, statusLabel, statusMeta, type DisplayStatus } from '../lib/taskStatus';
import { addCancelledSlides, cancelledItems } from './pptCancelled';
import { fitFontSize, textWidth, type TextPart } from './pptText';

const FONT = 'Tahoma'; // ships with Windows/Office and renders Thai
const SLIDE_W = 13.33;
const MARGIN = 0.35;

// Swimlane slide: a name column (with %) on the left, the timeline takes the rest.
const NAME_W = 4.6; // wide enough for full topic names (exports never cut names: Oat)
const TIMELINE_X = MARGIN + NAME_W + 0.1;
const TIMELINE_W = SLIDE_W - MARGIN - TIMELINE_X;
const HEADER_Y = 1.55;
const HEADER_H = 0.34;
const BODY_Y = HEADER_Y + HEADER_H;
const BODY_MAX_H = 6.72 - BODY_Y; // Today tag and legend sit below

export type MilestoneSlideInput = { project: Pick<ProjectDetail, 'name' | 'status' | 'assignees'>; tasks: Task[] };

/**
 * Milestone report, two slides per project:
 * 1. Swimlane: a table of the main topics (top-level tasks) with Plan/Actual dates, progress and
 *    status, and a timeline row per topic (plan bar with progress, ◆ on the due date). Row height
 *    shrinks so every main topic fits on the one slide.
 * 2. Milestone plan: numbered activities on month boxes with "We are here", and the work summary
 *    (overall progress, done, delayed, cancelled).
 * The cancelled work follows on its own slides.
 */
export async function exportMilestonePptx(items: MilestoneSlideInput[], fileName: string) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = fileName;
  for (const item of items) {
    addMilestoneSlide(pptx, item);
    addMilestonePlanSlide(pptx, item);
  }
  addCancelledSlides(pptx, items, fileName);
  await pptx.writeFile({ fileName: `${fileName.replace(/[\\/:*?"<>|]+/g, '_')}.pptx` });
}

export function addMilestoneSlide(pptx: PptxGenJS, { project, tasks }: MilestoneSlideInput) {
  const slide = pptx.addSlide();
  slide.background = { color: 'FFFFFF' };
  const roots = tasks.filter((task) => task.parentId === null);
  addTitleBand(slide, project, tasks, t('pptMilestoneTitle'));

  if (roots.length === 0) {
    slide.addText(t('milestone.empty'), { x: MARGIN, y: 3, w: SLIDE_W - 2 * MARGIN, h: 0.6, align: 'center', fontFace: FONT, fontSize: 16, color: '94A3B8' });
    return;
  }

  // A narrow name column; the rest of the slide is the timeline.
  const rowH = Math.min(0.8, BODY_MAX_H / roots.length);
  const fontSize = rowH >= 0.42 ? 11 : rowH >= 0.3 ? 9 : 7.5;
  const dateSize = Math.min(fontSize - 1.5, 9);
  const range = timelineRange(tasks);
  const dayW = TIMELINE_W / (range.end - range.start + 1);
  const xOf = (day: number) => TIMELINE_X + (day - range.start) * dayW;
  const bodyH = roots.length * rowH;
  const bottom = BODY_Y + bodyH;

  // Month columns: alternate shading so it reads like a calendar, month name on top.
  const monthFmt = new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
  slide.addShape('rect', { x: MARGIN, y: HEADER_Y, w: SLIDE_W - 2 * MARGIN, h: HEADER_H, fill: { color: '1E293B' }, line: { type: 'none' } });
  slide.addText(t('milestone.mainTopic'), { x: MARGIN + 0.1, y: HEADER_Y, w: NAME_W - 0.2, h: HEADER_H, valign: 'middle', fontFace: FONT, fontSize: 9, bold: true, color: 'FFFFFF' });
  let shade = false;
  for (let m = range.start; m <= range.end; m = addMonths(m, 1)) {
    const next = Math.min(addMonths(m, 1), range.end + 1);
    const w = (next - m) * dayW;
    if (shade) slide.addShape('rect', { x: xOf(m), y: BODY_Y, w, h: bodyH, fill: { color: 'F8FAFC' }, line: { type: 'none' } });
    shade = !shade;
    slide.addShape('line', { x: xOf(m), y: HEADER_Y, w: 0, h: HEADER_H + bodyH, line: { color: 'E2E8F0', width: 0.75 } });
    if (w > 0.35) slide.addText(monthFmt.format(dayDate(m)), { x: xOf(m), y: HEADER_Y, w, h: HEADER_H, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 9, bold: true, color: 'E2E8F0' });
  }

  const barH = Math.min(0.24, rowH * 0.34);
  const dia = barH * 1.5;
  roots.forEach((task, i) => {
    const y = BODY_Y + i * rowH;
    const mid = y + rowH / 2;
    const status = displayStatus(task);
    const meta = statusMeta[status];
    slide.addShape('line', { x: MARGIN, y: y + rowH, w: SLIDE_W - 2 * MARGIN, h: 0, line: { color: 'E2E8F0', width: 0.5 } });

    // Name column: status colour strip, WBS + name, % on the right
    slide.addShape('rect', { x: MARGIN, y: y + 0.06, w: 0.06, h: rowH - 0.12, fill: { color: meta.hex }, line: { type: 'none' } });
    // WBS + name in full, the automatic remark on its own line under it. Sized to fit the row
    // (PowerPoint does not shrink text by itself); never cut with … (Oat).
    const struck = isStruck(task);
    const name = struck ? `${task.name} (${t('cancel.badge')})` : task.name;
    const remark = autoRemarks(task).join(' · ');
    const nameBoxW = NAME_W - 0.9;
    const textW = nameBoxW - 0.1;
    const textH = rowH - 0.06;
    const parts: TextPart[] = [{ text: `${task.wbs}  ${name}`, bold: true }, ...(remark ? [{ text: remark, scale: 0.75 }] : [])];
    const nameSize = fitFontSize(parts, textW, textH, fontSize, 5.5);
    const remarkSize = nameSize * 0.75;
    slide.addText(
      [
        { text: `${task.wbs}  `, options: { color: '94A3B8' } },
        {
          text: name,
          options: struck ? { bold: true, color: '78716C', strike: 'sngStrike', breakLine: Boolean(remark) } : { bold: true, color: '1E293B', breakLine: Boolean(remark) },
        },
        ...(remark ? [{ text: remark, options: { fontSize: remarkSize, color: '475569' } }] : []),
      ],
      { x: MARGIN + 0.12, y, w: nameBoxW, h: rowH, valign: 'middle', fontFace: FONT, fontSize: nameSize, margin: [0, 0.05, 0, 0.05] },
    );
    slide.addText(`${task.progress}%`, { x: MARGIN + NAME_W - 0.8, y, w: 0.75, h: rowH, align: 'right', valign: 'middle', fontFace: FONT, fontSize, bold: true, color: meta.hex });

    // Timeline row: plan bar with progress, ◆ due date, dates beside the bar
    const pStart = toDayNum(task.planStart);
    const pEnd = toDayNum(task.planEnd);
    const left = xOf(pStart);
    const right = xOf(pEnd + 1);
    const planW = Math.max(0.06, right - left);
    if (task.baselineStart && task.baselineEnd && task.slipDays) {
      const bStart = toDayNum(task.baselineStart);
      const bEnd = toDayNum(task.baselineEnd);
      slide.addShape('rect', { x: xOf(bStart), y: mid - barH / 2 - 0.06, w: Math.max(0.04, (bEnd - bStart + 1) * dayW), h: 0.03, fill: { color: 'A78BFA' }, line: { type: 'none' } });
    }
    slide.addShape('roundRect', { x: left, y: mid - barH / 2, w: planW, h: barH, fill: { color: meta.lightHex }, line: { color: meta.hex, width: 0.75 }, rectRadius: barH / 2 });
    if (task.progress > 0) {
      slide.addShape('roundRect', { x: left, y: mid - barH / 2, w: Math.max(barH, (planW * task.progress) / 100), h: barH, fill: { color: meta.hex }, line: { type: 'none' }, rectRadius: barH / 2 });
    }
    // Actual: thin line under the bar; unfinished work runs to the Today line (the middle of today).
    if (task.actualStart) {
      const aStart = toDayNum(task.actualStart);
      const aEnd = task.actualEnd ? toDayNum(task.actualEnd) + 1 : Math.max(aStart, toDayNum(todayStr())) + 0.5;
      slide.addShape('rect', { x: xOf(aStart), y: mid + barH / 2 + 0.03, w: Math.max(0.04, (aEnd - aStart) * dayW), h: 0.045, fill: { color: meta.hex }, line: { type: 'none' } });
    }
    slide.addShape('diamond', { x: right - dia / 2, y: mid - dia / 2, w: dia, h: dia, fill: { color: meta.hex }, line: { color: 'FFFFFF', width: 1.25 } });

    // Struck through and labelled only when cancelled itself; a parent closed by cancelled sub-tasks keeps its date.
    const cancelled = isStruck(task);
    const endLabel = cancelled
      ? [
          { text: `${formatDate(task.planEnd)}  `, options: { color: '78716C', bold: true } },
          { text: `⊘ ${cancelText(task)}`, options: { color: 'B91C1C', bold: true } },
        ]
      : [
          { text: formatDate(task.planEnd), options: { color: '334155', bold: true } },
          ...(task.slipDays ? [{ text: `  ${formatSlip(task.slipDays)}`, options: { color: task.slipDays > 0 ? 'E11D48' : '059669', bold: true } }] : []),
        ];
    const labelW = cancelled ? 3.2 : 1.3;
    const startLabelW = 1.0;
    const roomRight = TIMELINE_X + TIMELINE_W - (right + dia / 2);
    if (roomRight >= labelW) {
      slide.addText(endLabel, { x: right + dia / 2 + 0.03, y, w: labelW, h: rowH, valign: 'middle', fontFace: FONT, fontSize: dateSize, fit: 'shrink' });
      if (left - TIMELINE_X >= startLabelW) {
        slide.addText(formatDate(task.planStart), { x: left - startLabelW - 0.03, y, w: startLabelW, h: rowH, align: 'right', valign: 'middle', fontFace: FONT, fontSize: dateSize, color: '64748B' });
      }
    } else if (left - TIMELINE_X >= 1.0) {
      // Near the right edge: both dates go on the left of the bar, never into the topic column.
      const x = Math.max(TIMELINE_X, left - (cancelled ? 3.6 : 2.0) - 0.05);
      slide.addText([{ text: `${formatDate(task.planStart)} – `, options: { color: '64748B' } }, ...endLabel], {
        x, y, w: left - 0.05 - x, h: rowH, fit: 'shrink', align: 'right', valign: 'middle', fontFace: FONT, fontSize: dateSize,
      });
    } else {
      // The bar spans the whole timeline: dates just under it.
      slide.addText([{ text: `${formatDate(task.planStart)} – `, options: { color: '64748B' } }, ...endLabel], {
        x: left, y: mid + barH / 2 + 0.08, w: Math.min(planW, cancelled ? 4.0 : 2.4), h: Math.max(0.16, y + rowH - (mid + barH / 2 + 0.08)), fit: 'shrink', valign: 'top', fontFace: FONT, fontSize: Math.min(dateSize, 8), margin: 0,
      });
    }
  });

  // Cancelled work is listed on its own slide; a pointer to it under the chart when there is room.
  const cancelledCount = cancelledItems([{ project, tasks }]).length;
  if (cancelledCount && bottom + 0.62 <= 6.85) {
    slide.addText(`⊘ ${t('pptCancelledNote', { n: cancelledCount })}`, {
      x: MARGIN, y: bottom + 0.34, w: 6, h: 0.26, valign: 'middle', fontFace: FONT, fontSize: 9, bold: true, color: '57534E',
    });
  }

  // Today: amber line through the rows with a tag in the header
  const today = toDayNum(todayStr());
  if (today >= range.start && today <= range.end) {
    const tx = xOf(today) + dayW / 2;
    slide.addShape('line', { x: tx, y: BODY_Y, w: 0, h: bodyH, line: { color: 'F59E0B', width: 1.75 } });
    // Wide enough for "Today dd/mm/yyyy" on one line; kept inside the slide.
    const tagX = Math.min(Math.max(tx - 0.6, TIMELINE_X), SLIDE_W - MARGIN - 1.2);
    slide.addShape('roundRect', { x: tagX, y: bottom + 0.04, w: 1.2, h: 0.22, fill: { color: 'F59E0B' }, line: { type: 'none' }, rectRadius: 0.05 });
    slide.addText(`${t('today')} ${formatDate(todayStr())}`, { x: tagX, y: bottom + 0.04, w: 1.2, h: 0.22, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 7, bold: true, color: 'FFFFFF', margin: 0 });
  }

  addLegend(slide, true);
  addGeneratedAt(slide);
}

/** One line with a ◆ on each main topic's due date (or actual finish); labels stack above and below. */
export function addMilestoneTimelineSlide(pptx: PptxGenJS, { project, tasks }: MilestoneSlideInput) {
  const slide = pptx.addSlide();
  slide.background = { color: 'FFFFFF' };
  const roots = tasks.filter((task) => task.parentId === null);
  addTitleBand(slide, project, tasks, t('pptMilestoneTimelineTitle'));
  if (roots.length === 0) {
    slide.addText(t('milestone.empty'), { x: MARGIN, y: 3, w: SLIDE_W - 2 * MARGIN, h: 0.6, align: 'center', fontFace: FONT, fontSize: 16, color: '94A3B8' });
    return;
  }

  const x0 = MARGIN + 0.1;
  const width = SLIDE_W - 2 * MARGIN - 0.2;
  const range = timelineRange(tasks);
  const dayW = width / (range.end - range.start + 1);
  const xOf = (day: number) => x0 + (day - range.start) * dayW;
  const points = milestonePoints(roots);
  const cardW = 1.9;
  const cardH = 0.62;
  const levelH = 0.76;
  const levels = stackLabels(points.map((p) => xOf(p.day + 1) - x0), cardW, width, 3);
  const up = Math.max(1, ...levels.map((l) => (l < 0 ? -l : 0)));
  const down = Math.max(1, ...levels.map((l) => (l > 0 ? l : 0)));
  const gridTop = 1.75;
  const gridBottom = 6.8;
  const used = (up + down) * levelH + 0.3;
  const axisY = gridTop + 0.1 + Math.max(0, (gridBottom - gridTop - 0.2 - used) / 2) + up * levelH + 0.15;

  // Months
  const monthFmt = new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit', timeZone: 'UTC' });
  for (let m = range.start; m <= range.end; m = addMonths(m, 1)) {
    const w = (Math.min(addMonths(m, 1), range.end + 1) - m) * dayW;
    if (w > 0.3) slide.addText(monthFmt.format(dayDate(m)), { x: xOf(m), y: 1.4, w, h: 0.3, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 9, bold: true, color: '475569' });
    slide.addShape('line', { x: xOf(m), y: gridTop - 0.3, w: 0, h: gridBottom - gridTop + 0.3, line: { color: 'E2E8F0', width: 0.5 } });
  }
  const today = toDayNum(todayStr());
  if (today >= range.start && today <= range.end) {
    const tx = xOf(today) + dayW / 2;
    slide.addShape('line', { x: tx, y: gridTop, w: 0, h: gridBottom - gridTop, line: { color: 'F59E0B', width: 1.5 } });
    slide.addText(t('today'), { x: tx - 0.4, y: gridBottom, w: 0.8, h: 0.2, align: 'center', fontFace: FONT, fontSize: 7, bold: true, color: 'D97706' });
  }

  // Phase spans along the axis, then the axis
  for (const p of points) {
    const a = toDayNum(p.task.planStart);
    const b = toDayNum(p.task.planEnd);
    slide.addShape('rect', { x: xOf(a), y: axisY - 0.04, w: Math.max(0.04, (b - a + 1) * dayW), h: 0.08, fill: { color: statusMeta[p.status].hex, transparency: 70 }, line: { type: 'none' } });
  }
  slide.addShape('line', { x: x0, y: axisY, w: width, h: 0, line: { color: 'CBD5E1', width: 2 } });

  points.forEach((p, i) => {
    const meta = statusMeta[p.status];
    const x = xOf(p.day + 1);
    const level = levels[i];
    const n = Math.abs(level);
    const above = level < 0;
    const cardX = Math.min(Math.max(x0, x - cardW / 2), x0 + width - cardW);
    const cardY = above ? axisY - 0.18 - cardH - (n - 1) * levelH : axisY + 0.18 + (n - 1) * levelH;
    // Stem from the card to the axis
    const stemY = above ? cardY + cardH : axisY;
    slide.addShape('line', { x, y: stemY, w: 0, h: above ? axisY - stemY : cardY - axisY, line: { color: meta.hex, width: 0.75 } });
    // Baseline due date: hollow violet ◆ joined to the current one by a dashed line
    if (p.baselineDay !== null) {
      const bx = xOf(p.baselineDay + 1);
      slide.addShape('line', { x: Math.min(bx, x), y: axisY, w: Math.abs(x - bx), h: 0, line: { color: '8B5CF6', width: 1.25, dashType: 'dash' } });
      slide.addShape('diamond', { x: bx - 0.08, y: axisY - 0.08, w: 0.16, h: 0.16, fill: { color: 'FFFFFF' }, line: { color: '8B5CF6', width: 1.25 } });
    }
    slide.addShape('diamond', { x: x - 0.12, y: axisY - 0.12, w: 0.24, h: 0.24, fill: { color: meta.hex }, line: { color: 'FFFFFF', width: 1.25 } });
    // Card
    slide.addShape('roundRect', { x: cardX, y: cardY, w: cardW, h: cardH, fill: { color: 'FFFFFF' }, line: { color: 'E2E8F0', width: 0.75 }, rectRadius: 0.05, shadow: { type: 'outer', blur: 3, offset: 1, angle: 90, color: '94A3B8', opacity: 0.25 } });
    slide.addShape('rect', { x: cardX, y: cardY, w: 0.06, h: cardH, fill: { color: meta.hex }, line: { type: 'none' } });
    // Full name, smaller for long names (never cut with …).
    const nameW = cardW - 0.24;
    const label = `${p.task.wbs} ${p.task.name}`;
    const nameSize = fitFontSize([{ text: label, bold: true }], nameW, 0.36, 9, 5.5);
    const shown = p.task.name;
    slide.addText(
      [
        { text: `${p.task.wbs} `, options: { color: '94A3B8' } },
        isStruck(p.task)
          ? { text: shown, options: { bold: true, color: '78716C', strike: 'sngStrike' } }
          : { text: shown, options: { bold: true, color: '1E293B' } },
      ],
      { x: cardX + 0.1, y: cardY + 0.03, w: cardW - 0.14, h: 0.36, fontFace: FONT, fontSize: nameSize, valign: 'middle', margin: [0, 0.05, 0, 0.05] },
    );
    const done = p.task.status === 'DONE' && p.task.actualEnd;
    if (p.status === 'CANCELLED') {
      const reason = `⊘ ${cancelText(p.task)}`;
      slide.addText(reason, {
        x: cardX + 0.1, y: cardY + 0.38, w: cardW - 0.14, h: 0.22, fontFace: FONT, fontSize: fitFontSize([{ text: reason, bold: true }], cardW - 0.24, 0.22, 7.5, 5), bold: true, color: 'B91C1C', valign: 'middle', margin: [0, 0.05, 0, 0.05],
      });
      return;
    }
    slide.addText(
      [
        { text: formatDate(done ? p.task.actualEnd : p.task.planEnd), options: { color: '475569' } },
        { text: `   ${p.task.progress}%`, options: { bold: true, color: meta.hex } },
        ...(p.task.slipDays ? [{ text: `   ${formatSlip(p.task.slipDays)}`, options: { bold: true, color: p.task.slipDays > 0 ? 'E11D48' : '059669' } }] : []),
      ],
      { x: cardX + 0.1, y: cardY + 0.38, w: cardW - 0.14, h: 0.22, fontFace: FONT, fontSize: 8, valign: 'middle', margin: [0, 0.05, 0, 0.05] },
    );
  });

  addLegend(slide);
  addGeneratedAt(slide);
}

/** Work item counts for the summaries: cancelled work is not delivered, so it is out of progress and done. */
function workSummary(project: MilestoneSlideInput['project'], tasks: Task[]) {
  const leaves = tasks.filter((task) => !task.hasChildren && task.status !== 'CANCELLED');
  return {
    progress: Math.round(currentActualPct(tasks)),
    total: leaves.length,
    done: leaves.filter((task) => task.status === 'DONE').length,
    delayed: leaves.filter((task) => task.isDelayed).length,
    cancelled: cancelledItems([{ project, tasks }]).length,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Oct 26", or "October 2026" when `long`. */
const monthName = (day: number, long = false) => {
  const d = dayDate(day);
  return long
    ? new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d)
    : `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
};

/** "1–31 Jul 2026", "1 Sep–23 Oct 2026", "15 Dec 2026–10 Jan 2027": day first, never the year first. */
export function dateRangeLabel(start: string, end: string) {
  const [y1, m1, d1] = start.split('-').map(Number);
  const [y2, m2, d2] = end.split('-').map(Number);
  if (start === end) return `${d1} ${MONTHS[m1 - 1]} ${y1}`;
  if (y1 !== y2) return `${d1} ${MONTHS[m1 - 1]} ${y1}–${d2} ${MONTHS[m2 - 1]} ${y2}`;
  if (m1 !== m2) return `${d1} ${MONTHS[m1 - 1]}–${d2} ${MONTHS[m2 - 1]} ${y2}`;
  return `${d1}–${d2} ${MONTHS[m2 - 1]} ${y2}`;
}

// Milestone plan slide
const PLAN_NAME_W = 3.75;
const PLAN_X = MARGIN + PLAN_NAME_W;
const PLAN_W = SLIDE_W - MARGIN - PLAN_X;
const PLAN_HEADER_Y = 1.78;
const PLAN_HEADER_H = 0.32;
const PLAN_BODY_Y = PLAN_HEADER_Y + PLAN_HEADER_H + 0.06;
const PLAN_BODY_MAX_H = 6.72 - PLAN_BODY_Y;

/**
 * Milestone plan: a numbered row per main topic on month boxes (months still to come in grey), a
 * bar with its date range, a red "We are here" line on today, and the work summary
 * on the right of the title.
 */
export function addMilestonePlanSlide(pptx: PptxGenJS, { project, tasks }: MilestoneSlideInput) {
  const slide = pptx.addSlide();
  slide.background = { color: 'FFFFFF' };
  const roots = tasks.filter((task) => task.parentId === null);
  const range = timelineRange(tasks);
  const sum = workSummary(project, tasks);

  // Title and period on the left, the summary cards on the right
  const cards = [
    { label: t('pptPlanOverall'), value: `${sum.progress}%`, sub: t('pptPlanOverallSub'), color: '4338CA', light: 'EEF2FF' },
    { label: t('pptPlanDone'), value: String(sum.done), sub: t('pptPlanOfItems', { n: sum.total }), color: '047857', light: 'ECFDF5' },
    { label: t('pptPlanDelayed'), value: String(sum.delayed), sub: t('pptPlanOfItems', { n: sum.total }), color: sum.delayed ? 'BE123C' : '64748B', light: sum.delayed ? 'FFF1F2' : 'F8FAFC' },
    { label: t('pptPlanCancelled'), value: String(sum.cancelled), sub: t('pptPlanNotDelivered'), color: '57534E', light: 'F5F5F4' },
  ];
  const cardW = 1.42;
  const cardGap = 0.1;
  const cardsX = SLIDE_W - MARGIN - cards.length * cardW - (cards.length - 1) * cardGap;
  cards.forEach((c, i) => {
    const x = cardsX + i * (cardW + cardGap);
    slide.addShape('roundRect', { x, y: 0.28, w: cardW, h: 1.1, fill: { color: c.light }, line: { color: c.color, width: 0.75 }, rectRadius: 0.08 });
    slide.addShape('rect', { x: x + 0.12, y: 0.28, w: cardW - 0.24, h: 0.05, fill: { color: c.color }, line: { type: 'none' } });
    slide.addText(c.label, { x, y: 0.36, w: cardW, h: 0.24, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 9, bold: true, color: c.color, margin: 0 });
    slide.addText(c.value, { x, y: 0.6, w: cardW, h: 0.46, align: 'center', valign: 'middle', fontFace: FONT, fontSize: fitFontSize([{ text: c.value, bold: true }], cardW - 0.2, 0.4, 24, 14), bold: true, color: c.color, margin: 0 });
    slide.addText(c.sub, { x, y: 1.07, w: cardW, h: 0.22, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 7.5, color: '64748B', margin: 0 });
  });
  const titleW = cardsX - MARGIN - 0.25;
  const title = `${project.name} ${t('pptPlanTitle')}`;
  const titleSize = fitFontSize([{ text: title, bold: true }], titleW, 0.85, 26, 12);
  slide.addText(title, { x: MARGIN, y: 0.22, w: titleW, h: 0.9, valign: 'middle', fontFace: FONT, fontSize: titleSize, bold: true, color: '111827', margin: 0 });
  slide.addText(`${t('pptPlanTimeline')}: ${monthName(range.start, true)} – ${monthName(startOfMonth(range.end), true)}`, {
    x: MARGIN, y: 1.12, w: titleW, h: 0.3, valign: 'middle', fontFace: FONT, fontSize: 12, color: '475569', margin: 0,
  });

  if (roots.length === 0) {
    slide.addText(t('milestone.empty'), { x: MARGIN, y: 3.5, w: SLIDE_W - 2 * MARGIN, h: 0.6, align: 'center', fontFace: FONT, fontSize: 16, color: '94A3B8' });
    return;
  }

  const dayW = PLAN_W / (range.end - range.start + 1);
  const xOf = (day: number) => PLAN_X + (day - range.start) * dayW;
  const rowH = Math.min(0.62, PLAN_BODY_MAX_H / roots.length);
  const bodyH = roots.length * rowH;
  const bottom = PLAN_BODY_Y + bodyH;
  const today = toDayNum(todayStr());
  const thisMonth = startOfMonth(today);

  // Row bands first, so the month highlight and bars sit on top of them
  roots.forEach((_, i) => {
    if (i % 2 === 0) slide.addShape('rect', { x: MARGIN, y: PLAN_BODY_Y + i * rowH, w: SLIDE_W - 2 * MARGIN, h: rowH, fill: { color: 'F3F4F6' }, line: { type: 'none' } });
  });

  // Activity heading and the month boxes: past and current months black, months to come grey
  slide.addText(t('pptPlanActivity'), { x: MARGIN, y: PLAN_HEADER_Y, w: PLAN_NAME_W - 0.1, h: PLAN_HEADER_H, valign: 'middle', fontFace: FONT, fontSize: 11, bold: true, color: '111827', margin: [0, 0.08, 0, 0.08] });
  for (let m = range.start; m <= range.end; m = addMonths(m, 1)) {
    const next = Math.min(addMonths(m, 1), range.end + 1);
    const x = xOf(m) + 0.025;
    const w = (next - m) * dayW - 0.05;
    const future = m > thisMonth;
    slide.addShape('rect', { x, y: PLAN_HEADER_Y, w, h: PLAN_HEADER_H, fill: { color: future ? '9CA3AF' : '111827' }, line: { type: 'none' } });
    if (w > 0.3) {
      const label = monthName(m);
      slide.addText(label, { x, y: PLAN_HEADER_Y, w, h: PLAN_HEADER_H, align: 'center', valign: 'middle', fontFace: FONT, fontSize: fitFontSize([{ text: label, bold: true }], w - 0.04, PLAN_HEADER_H, 10, 6.5), bold: true, color: 'FFFFFF', margin: 0 });
    }
    slide.addShape('line', { x: xOf(m), y: PLAN_BODY_Y, w: 0, h: bodyH, line: { color: 'E5E7EB', width: 0.5 } });
  }

  // We are here: one red line on today under the bars and labels, a red arrow and label above the month boxes
  if (today >= range.start && today <= range.end) {
    const cx = xOf(today) + dayW / 2;
    slide.addShape('line', { x: cx, y: PLAN_BODY_Y, w: 0, h: bodyH, line: { color: 'DC2626', width: 2 } });
    slide.addShape('downArrow', { x: cx - 0.1, y: PLAN_HEADER_Y - 0.26, w: 0.2, h: 0.24, fill: { color: 'DC2626' }, line: { type: 'none' } });
    const tagW = 1.0;
    const tagX = Math.min(cx + 0.12, SLIDE_W - MARGIN - tagW);
    slide.addText(t('pptPlanHere'), { x: tagX, y: PLAN_HEADER_Y - 0.3, w: tagW, h: 0.26, valign: 'middle', fontFace: FONT, fontSize: 10, bold: true, italic: true, color: 'DC2626', margin: 0 });
  }

  const nameSizeMax = rowH >= 0.5 ? 11 : rowH >= 0.36 ? 9.5 : 8;
  const barH = Math.min(0.26, rowH * 0.48);
  roots.forEach((task, i) => {
    const y = PLAN_BODY_Y + i * rowH;
    const mid = y + rowH / 2;
    const status = displayStatus(task);
    const meta = statusMeta[status];
    const struck = isStruck(task);

    // Number and name
    const numW = 0.5;
    slide.addText(String(i + 1).padStart(2, '0'), { x: MARGIN, y, w: numW, h: rowH, align: 'center', valign: 'middle', fontFace: FONT, fontSize: Math.min(12, nameSizeMax + 1), bold: true, color: '2563EB', margin: 0 });
    const nameW = PLAN_NAME_W - numW - 0.15;
    const nameSize = fitFontSize([{ text: task.name }], nameW - 0.1, rowH - 0.04, nameSizeMax, 5.5);
    slide.addText(task.name, {
      x: MARGIN + numW, y, w: nameW, h: rowH, valign: 'middle', fontFace: FONT, fontSize: nameSize, color: struck ? '78716C' : '1F2937', strike: struck ? 'sngStrike' : undefined, margin: [0, 0.05, 0, 0.05],
    });

    // Bar in the status colour; date range (and progress) beside it
    const left = xOf(toDayNum(task.planStart));
    const right = xOf(toDayNum(task.planEnd) + 1);
    const w = Math.max(0.08, right - left);
    slide.addShape('roundRect', { x: left, y: mid - barH / 2, w, h: barH, fill: { color: struck ? 'D6D3D1' : meta.hex }, line: { type: 'none' }, rectRadius: Math.min(barH / 2, w / 2) });
    const label = [
      { text: dateRangeLabel(task.planStart, task.planEnd), options: { color: '374151' } },
      struck
        ? { text: `   ⊘ ${t('cancel.badge')}`, options: { color: 'B91C1C', bold: true } }
        : { text: `   ${task.progress}%`, options: { color: meta.hex, bold: true } },
    ];
    const labelSize = Math.min(9, nameSizeMax - 1);
    const labelW = textWidth(label.map((part) => part.text).join(''), labelSize, true) + 0.1;
    const box = { y, h: rowH, valign: 'middle' as const, fontFace: FONT, fontSize: labelSize, margin: 0 };
    if (SLIDE_W - MARGIN - (right + 0.06) >= labelW) slide.addText(label, { ...box, x: right + 0.06, w: labelW });
    else if (left - 0.06 - PLAN_X >= labelW) slide.addText(label, { ...box, x: left - 0.06 - labelW, w: labelW, align: 'right' });
    else slide.addText(label, { ...box, x: Math.max(PLAN_X, Math.min(left, SLIDE_W - MARGIN - labelW)), y: mid + barH / 2, h: Math.max(0.16, y + rowH - (mid + barH / 2)), w: labelW, fontSize: Math.min(labelSize, 7.5) });
  });

  // Legend: the statuses on this slide, then We are here; footer line under it
  const shown = (['DONE', 'DONE_LATE', 'DONE_PARTIAL', 'IN_PROGRESS', 'DELAYED', 'NOT_STARTED', 'CANCELLED'] as DisplayStatus[]).filter((s) => roots.some((task) => displayStatus(task) === s));
  const legendY = Math.min(6.86, bottom + 0.14);
  let lx = MARGIN;
  for (const s of shown) {
    const label = statusLabel(s);
    slide.addShape('roundRect', { x: lx, y: legendY + 0.07, w: 0.32, h: 0.14, fill: { color: s === 'CANCELLED' ? 'D6D3D1' : statusMeta[s].hex }, line: { type: 'none' }, rectRadius: 0.07 });
    const w = textWidth(label, 8.5) + 0.2;
    slide.addText(label, { x: lx + 0.38, y: legendY, w, h: 0.28, valign: 'middle', fontFace: FONT, fontSize: 8.5, color: '374151', margin: 0 });
    lx += 0.38 + w + 0.15;
  }
  slide.addShape('line', { x: lx + 0.16, y: legendY + 0.03, w: 0, h: 0.22, line: { color: 'DC2626', width: 2 } });
  slide.addText(t('pptPlanHere'), { x: lx + 0.38, y: legendY, w: 1.1, h: 0.28, valign: 'middle', fontFace: FONT, fontSize: 8.5, color: '374151', margin: 0 });

  slide.addShape('line', { x: MARGIN, y: 7.18, w: SLIDE_W - 2 * MARGIN, h: 0, line: { color: 'D1D5DB', width: 0.75 } });
  slide.addText(`${project.name}  ·  ${projectStatusLabel(project.status)}`, { x: MARGIN, y: 7.22, w: 7.5, h: 0.2, valign: 'middle', fontFace: FONT, fontSize: 7.5, color: '6B7280', margin: 0 });
  slide.addText(t('pptGeneratedAt', { date: new Date().toLocaleString(locale()) }), {
    x: SLIDE_W - MARGIN - 3, y: 7.22, w: 3, h: 0.2, align: 'right', valign: 'middle', fontFace: FONT, fontSize: 7.5, color: '6B7280', margin: 0,
  });
}

/** Generation time under the legend, at the bottom right. */
function addGeneratedAt(slide: PptxGenJS.Slide) {
  slide.addText(t('pptGeneratedAt', { date: new Date().toLocaleString(locale()) }), {
    x: SLIDE_W - MARGIN - 2.6, y: 7.26, w: 2.6, h: 0.2, align: 'right', valign: 'middle', fontFace: FONT, fontSize: 7, color: '94A3B8', margin: 0,
  });
}

/** ◆ per status, the baseline line and Today, along the bottom of a milestone slide. */
function addLegend(slide: PptxGenJS.Slide, explainBar = false) {
  const items: { label: string; draw: (x: number) => void }[] = [
    ...(explainBar
      ? [{
          label: t('pptBarLegend'),
          draw: (x: number) => {
            slide.addShape('roundRect', { x: x - 0.25, y: 7.09, w: 0.4, h: 0.12, fill: { color: 'DBEAFE' }, line: { color: '3B82F6', width: 0.5 }, rectRadius: 0.06 });
            slide.addShape('roundRect', { x: x - 0.25, y: 7.09, w: 0.22, h: 0.12, fill: { color: '3B82F6' }, line: { type: 'none' }, rectRadius: 0.06 });
            slide.addShape('rect', { x: x - 0.25, y: 7.24, w: 0.3, h: 0.035, fill: { color: '3B82F6' }, line: { type: 'none' } });
          },
        }]
      : []),
    ...(['DONE', 'DONE_LATE', 'DONE_PARTIAL', 'IN_PROGRESS', 'DELAYED', 'NOT_STARTED', 'CANCELLED'] as DisplayStatus[]).map((s) => ({
      label: statusLabel(s),
      draw: (x: number) => slide.addShape('diamond', { x, y: 7.08, w: 0.14, h: 0.14, fill: { color: statusMeta[s].hex }, line: { type: 'none' } }),
    })),
    { label: t('baseline.button'), draw: (x: number) => slide.addShape('rect', { x: x - 0.05, y: 7.135, w: 0.24, h: 0.03, fill: { color: 'A78BFA' }, line: { type: 'none' } }) },
    { label: t('today'), draw: (x: number) => slide.addShape('line', { x: x + 0.07, y: 7.06, w: 0, h: 0.18, line: { color: 'F59E0B', width: 1.5 } }) },
  ];
  let x = MARGIN + (explainBar ? 0.25 : 0);
  items.forEach((item, i) => {
    const w = explainBar && i === 0 ? 2.5 : explainBar ? 1.05 : 1.25;
    item.draw(x);
    slide.addText(item.label, { x: x + 0.2, y: 7.0, w: w - 0.2, h: 0.3, fontFace: FONT, fontSize: 8, color: '475569', fit: 'shrink' });
    x += w;
  });
}

/** Dark title band with the project name, plan period and the KPIs (cancelled only when there is some) (shared by both milestone slides). */
function addTitleBand(slide: PptxGenJS.Slide, project: MilestoneSlideInput['project'], tasks: Task[], kicker: string) {
  // Cancelled work is not delivered: left out of progress and the done count.
  const roots = tasks.filter((task) => task.parentId === null && task.status !== 'CANCELLED');
  const { progress, total, done, delayed, cancelled } = workSummary(project, tasks);
  const planStart = roots.map((task) => task.planStart).sort()[0];
  const planEnd = roots.map((task) => task.planEnd).sort().at(-1);

  // Title band
  slide.addShape('rect', { x: 0, y: 0, w: SLIDE_W, h: 1.15, fill: { color: '1E293B' }, line: { type: 'none' } });
  slide.addShape('rect', { x: 0, y: 1.15, w: SLIDE_W, h: 0.05, fill: { color: '6366F1' }, line: { type: 'none' } });
  slide.addText(kicker, { x: MARGIN, y: 0.12, w: 6, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: 'A5B4FC' });
  // KPIs sit on the right; the name takes what is left, smaller (then cut) when it is long.
  const kpis = [
    { label: t('overallProgress'), value: `${progress}%`, color: 'FFFFFF' },
    { label: t('doneTasks'), value: `${done}/${total}`, color: '6EE7B7' },
    { label: t('delayedTasks'), value: String(delayed), color: delayed ? 'FDA4AF' : 'FFFFFF' },
    ...(cancelled ? [{ label: t('pptCancelledKpi'), value: String(cancelled), color: 'D6D3D1' }] : []),
  ];
  const kpiX = SLIDE_W - MARGIN - kpis.length * 1.33;
  const nameW = kpiX - MARGIN - 0.2;
  const nameSize = fitFontSize([{ text: project.name, bold: true }], nameW - 0.1, 0.45, 22, 10);
  slide.addText(project.name, { x: MARGIN, y: 0.38, w: nameW, h: 0.5, fontFace: FONT, fontSize: nameSize, bold: true, color: 'FFFFFF' });
  slide.addText(
    `${projectStatusLabel(project.status)}  ·  ${t('planPeriod')}: ${planStart ? `${formatDate(planStart)} - ${formatDate(planEnd)}` : '-'}`,
    { x: MARGIN, y: 0.82, w: nameW, h: 0.28, fontFace: FONT, fontSize: 10, color: 'CBD5E1' },
  );

  kpis.forEach((k, i) => {
    const x = kpiX + i * 1.33;
    slide.addText(k.value, { x, y: 0.22, w: 1.3, h: 0.5, align: 'center', fontFace: FONT, fontSize: fitFontSize([{ text: k.value, bold: true }], 1.2, 0.3, 17, 11), bold: true, color: k.color });
    slide.addText(k.label, { x, y: 0.72, w: 1.3, h: 0.3, align: 'center', fontFace: FONT, fontSize: 9, color: 'CBD5E1' });
  });

}

const cancelText = (task: Task) => `${t('cancel.label')}: ${cancelReasonText(task)}`;

function timelineRange(tasks: Task[]) {
  const today = toDayNum(todayStr());
  let min = Infinity;
  let max = -Infinity;
  for (const task of tasks) {
    min = Math.min(min, toDayNum(task.planStart), task.actualStart ? toDayNum(task.actualStart) : Infinity, task.baselineStart ? toDayNum(task.baselineStart) : Infinity);
    max = Math.max(max, toDayNum(task.planEnd), task.actualEnd ? toDayNum(task.actualEnd) : -Infinity, task.baselineEnd ? toDayNum(task.baselineEnd) : -Infinity);
  }
  if (tasks.some((task) => task.actualStart && !task.actualEnd)) max = Math.max(max, today);
  if (!Number.isFinite(min)) min = max = today;
  return { start: startOfMonth(min), end: addMonths(startOfMonth(max), 1) - 1 };
}
