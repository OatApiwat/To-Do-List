import PptxGenJS from 'pptxgenjs';
import type { ProjectDetail, ProjectPlanChange, Task } from '../api/projects';
import { appDateOf, dayDate, toDayNum, todayStr } from '../lib/dates';
import { formatDate, formatSlip } from '../lib/format';
import { locale, t } from '../lib/i18n';
import { buildSCurve, formatVariance, projectHealth, ragMeta, type ProjectHealth, type Rag } from '../lib/projectHealth';
import { displayStatus, statusLabel, statusMeta } from '../lib/taskStatus';
import { addMilestoneSlide, addMilestoneTimelineSlide } from './exportMilestonePptx';
import { addCancelledSlides, cancelledItems } from './pptCancelled';

const FONT = 'Tahoma'; // ships with Windows/Office and renders Thai
const SLIDE_W = 13.33;
const MARGIN = 0.4;
const CONTENT_W = SLIDE_W - 2 * MARGIN;
const DARK = '1E293B';
const ACCENT = '6366F1';

export type ExecutiveProject = {
  project: Pick<ProjectDetail, 'name' | 'status' | 'assignees'>;
  tasks: Task[];
  changes: ProjectPlanChange[];
};

type Row = ExecutiveProject & { health: ProjectHealth };

/**
 * Executive report: cover, summary with KPIs + S-curve + key messages, portfolio table,
 * one Milestone slide per project, delayed items, plan changes, upcoming items and a
 * decisions slide. Everything is native PowerPoint (tables, shapes, an editable chart).
 */
export async function exportExecutivePptx(items: ExecutiveProject[], options: { fileName: string; preparedBy: string }) {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = options.fileName;
  const asOf = formatDate(todayStr());
  const rows: Row[] = items.map((item) => ({ ...item, health: projectHealth(item.tasks, item.project.status === 'ACTIVE') }));

  addCover(pptx, rows, asOf, options.preparedBy);
  addSummary(pptx, rows, asOf);
  if (rows.length > 1) addPortfolio(pptx, rows, asOf);
  for (const row of rows) {
    addMilestoneTimelineSlide(pptx, row);
    addMilestoneSlide(pptx, row);
  }
  addDelayed(pptx, rows, asOf);
  addCancelledSlides(pptx, rows, t('exec.title'));
  addChanges(pptx, rows, asOf);
  addUpcoming(pptx, rows, asOf);
  addDecisions(pptx, rows, asOf);

  await pptx.writeFile({ fileName: `${options.fileName.replace(/[\\/:*?"<>|]+/g, '_')}.pptx` });
}

// ---------- shared pieces ----------

function contentSlide(pptx: PptxGenJS, title: string, subtitle: string, asOf: string) {
  const slide = pptx.addSlide();
  slide.background = { color: 'FFFFFF' };
  slide.addShape('rect', { x: 0, y: 0, w: SLIDE_W, h: 0.95, fill: { color: DARK }, line: { type: 'none' } });
  slide.addShape('rect', { x: 0, y: 0.95, w: SLIDE_W, h: 0.05, fill: { color: ACCENT }, line: { type: 'none' } });
  slide.addText(title, { x: MARGIN, y: 0.1, w: 9, h: 0.5, fontFace: FONT, fontSize: 22, bold: true, color: 'FFFFFF', fit: 'shrink' });
  if (subtitle) slide.addText(subtitle, { x: MARGIN, y: 0.56, w: 9, h: 0.3, fontFace: FONT, fontSize: 10, color: 'CBD5E1' });
  slide.addText(t('exec.asOf', { date: asOf }), { x: SLIDE_W - MARGIN - 3.5, y: 0.3, w: 3.5, h: 0.35, align: 'right', fontFace: FONT, fontSize: 10, color: 'A5B4FC' });
  slide.addShape('line', { x: MARGIN, y: 7.08, w: CONTENT_W, h: 0, line: { color: 'E2E8F0', width: 0.75 } });
  slide.addText(t('exec.title'), { x: MARGIN, y: 7.1, w: 6, h: 0.28, fontFace: FONT, fontSize: 8, color: '94A3B8' });
  slide.slideNumber = { x: SLIDE_W - MARGIN - 0.6, y: 7.1, w: 0.6, h: 0.28, fontFace: FONT, fontSize: 8, color: '94A3B8', align: 'right' };
  return slide;
}

const headerCell = (text: string, align: 'left' | 'center' | 'right' = 'left'): PptxGenJS.TableCell => ({
  text,
  options: { bold: true, color: 'FFFFFF', fill: { color: '334155' }, align, valign: 'middle' },
});

const cell = (text: string, opts: PptxGenJS.TableCellProps = {}): PptxGenJS.TableCell => ({ text, options: { valign: 'middle', ...opts } });

function table(slide: PptxGenJS.Slide, rows: PptxGenJS.TableRow[], colW: number[], y: number, rowH = 0.36, fontSize = 10) {
  // Zebra striping on body rows (header is row 0).
  rows.forEach((row, i) => {
    if (i === 0 || i % 2 === 1) return;
    for (const c of row) c.options = { fill: { color: 'F8FAFC' }, ...c.options };
  });
  slide.addTable(rows, {
    x: MARGIN, y, w: colW.reduce((a, b) => a + b, 0), colW, rowH, fontFace: FONT, fontSize, color: '1E293B',
    border: { type: 'solid', pt: 0.5, color: 'E2E8F0' }, margin: [0.03, 0.06, 0.03, 0.06], autoPage: false,
  });
}

function emptyNote(slide: PptxGenJS.Slide, text: string) {
  slide.addShape('roundRect', { x: MARGIN + 2, y: 3, w: CONTENT_W - 4, h: 1.1, fill: { color: 'F0FDF4' }, line: { color: 'BBF7D0', width: 1 }, rectRadius: 0.12 });
  slide.addText(text, { x: MARGIN + 2, y: 3, w: CONTENT_W - 4, h: 1.1, align: 'center', valign: 'middle', fontFace: FONT, fontSize: 16, color: '15803D' });
}

const ragPill = (rag: Rag): PptxGenJS.TableCell =>
  cell(`● ${t(`exec.rag.${rag}` as const)}`, { color: ragMeta[rag].hex, bold: true, fill: { color: ragMeta[rag].lightHex }, align: 'center' });

/** A task's PICs; a parent without its own PIC shows the PICs of the tasks under it. */
function owners(task: Task, all: Task[]) {
  const names = task.assignees.length ? task.assignees.map((a) => a.name) : picNames(all.filter((other) => other.wbs.startsWith(`${task.wbs}.`)));
  return names.length ? names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '') : '-';
}

const picNames = (tasks: Task[]) => [...new Set(tasks.flatMap((task) => task.assignees.map((a) => a.name)))];

/** Portfolio totals weighted by each project's working days. */
function totals(rows: Row[]) {
  const all = rows.flatMap((row) => row.tasks);
  const health = projectHealth(all);
  const rag: Record<Rag, number> = { GREEN: 0, AMBER: 0, RED: 0, NONE: 0 };
  for (const row of rows) rag[row.health.rag]++;
  return { all, health, rag };
}

// ---------- slides ----------

function addCover(pptx: PptxGenJS, rows: Row[], asOf: string, preparedBy: string) {
  const slide = pptx.addSlide();
  slide.background = { color: DARK };
  slide.addShape('rect', { x: 0, y: 0, w: 0.25, h: 7.5, fill: { color: ACCENT }, line: { type: 'none' } });
  slide.addShape('ellipse', { x: 9.4, y: -1.6, w: 6, h: 6, fill: { color: '334155', transparency: 40 }, line: { type: 'none' } });
  slide.addShape('ellipse', { x: 10.8, y: 3.9, w: 4, h: 4, fill: { color: ACCENT, transparency: 70 }, line: { type: 'none' } });
  slide.addText(t('exec.kicker'), { x: 0.9, y: 2.0, w: 8, h: 0.4, fontFace: FONT, fontSize: 14, bold: true, color: 'A5B4FC', charSpacing: 2 });
  slide.addText(t('exec.title'), { x: 0.9, y: 2.45, w: 9.5, h: 1.0, fontFace: FONT, fontSize: 40, bold: true, color: 'FFFFFF', fit: 'shrink' });
  const scope = rows.length === 1 ? rows[0].project.name : t('exec.projectsCount', { n: rows.length });
  slide.addText(scope, { x: 0.9, y: 3.5, w: 9.5, h: 0.6, fontFace: FONT, fontSize: 20, color: 'E2E8F0', fit: 'shrink' });
  slide.addShape('rect', { x: 0.9, y: 4.35, w: 1.2, h: 0.05, fill: { color: ACCENT }, line: { type: 'none' } });
  slide.addText(
    [
      { text: t('exec.asOf', { date: asOf }), options: { breakLine: true } },
      { text: t('exec.preparedBy', { name: preparedBy }) },
    ],
    { x: 0.9, y: 4.55, w: 8, h: 0.8, fontFace: FONT, fontSize: 13, color: 'CBD5E1', paraSpaceAfter: 4 },
  );
}

function addSummary(pptx: PptxGenJS, rows: Row[], asOf: string) {
  const slide = contentSlide(pptx, t('exec.summary'), rows.length === 1 ? rows[0].project.name : t('exec.projectsCount', { n: rows.length }), asOf);
  const { all, health, rag } = totals(rows);

  // KPI cards
  const varianceColor = health.variance >= 0 ? '059669' : health.variance >= -5 ? 'D97706' : 'E11D48';
  const kpis = [
    { label: t('exec.planPct'), value: `${health.plan}%`, color: '0369A1', bg: 'E0F2FE' },
    { label: t('exec.actualPct'), value: `${health.actual}%`, color: '4338CA', bg: 'E0E7FF' },
    { label: t('exec.variance'), value: formatVariance(health.variance), color: varianceColor, bg: 'F8FAFC' },
    { label: t('delayedTasks'), value: String(health.delayed), color: health.delayed ? 'E11D48' : '059669', bg: health.delayed ? 'FFF1F2' : 'ECFDF5' },
  ];
  const cardW = (7.7 - 3 * 0.2) / 4;
  kpis.forEach((k, i) => {
    const x = MARGIN + i * (cardW + 0.2);
    slide.addShape('roundRect', { x, y: 1.2, w: cardW, h: 1.05, fill: { color: k.bg }, line: { type: 'none' }, rectRadius: 0.1 });
    slide.addText(k.value, { x, y: 1.25, w: cardW, h: 0.6, align: 'center', fontFace: FONT, fontSize: 26, bold: true, color: k.color, fit: 'shrink' });
    slide.addText(k.label, { x, y: 1.85, w: cardW, h: 0.3, align: 'center', fontFace: FONT, fontSize: 10, color: '475569' });
  });

  // S-curve (native, editable line chart)
  slide.addText(t('exec.sCurve'), { x: MARGIN, y: 2.45, w: 7.7, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: '1E293B' });
  const curve = buildSCurve(all);
  if (curve) {
    const fmt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const labels = curve.days.map((day) => fmt.format(dayDate(day)));
    // Baseline first so the current plan draws on top when they overlap.
    const series = [
      ...(curve.baseline ? [{ name: t('exec.sBaseline'), labels, values: curve.baseline }] : []),
      { name: t('exec.sPlan'), labels, values: curve.plan },
      { name: t('exec.sActual'), labels, values: curve.actual as number[] },
    ];
    slide.addChart(pptx.ChartType.line, series, {
      x: MARGIN, y: 2.75, w: 7.7, h: 3.95,
      chartColors: curve.baseline ? ['C4B5FD', '38BDF8', '4F46E5'] : ['38BDF8', '4F46E5'],
      lineSize: 2.5, lineDataSymbol: 'none', displayBlanksAs: 'gap',
      valAxisMinVal: 0, valAxisMaxVal: 100, valAxisMajorUnit: 25, valAxisLabelFontSize: 8, valAxisLabelColor: '64748B',
      valGridLine: { color: 'E2E8F0', size: 0.5 }, catGridLine: { style: 'none' },
      catAxisLabelFontSize: 8, catAxisLabelColor: '64748B', catAxisLabelRotate: labels.length > 14 ? -45 : 0,
      catAxisLineShow: false, valAxisLineShow: false,
      showLegend: true, legendPos: 't', legendFontSize: 9, legendFontFace: FONT,
    });
    slide.addText(t('exec.sNote'), { x: MARGIN, y: 6.72, w: 7.7, h: 0.25, fontFace: FONT, fontSize: 7.5, italic: true, color: '94A3B8' });
  }

  // Right column: health counts + key messages
  const rx = 8.45;
  const rw = SLIDE_W - MARGIN - rx;
  (['GREEN', 'AMBER', 'RED'] as Rag[]).forEach((r, i) => {
    const w = (rw - 0.2) / 3;
    const x = rx + i * (w + 0.1);
    slide.addShape('roundRect', { x, y: 1.2, w, h: 1.05, fill: { color: ragMeta[r].lightHex }, line: { type: 'none' }, rectRadius: 0.1 });
    slide.addText(String(rag[r]), { x, y: 1.25, w, h: 0.6, align: 'center', fontFace: FONT, fontSize: 26, bold: true, color: ragMeta[r].hex });
    slide.addText(t(`exec.rag.${r}` as const), { x, y: 1.85, w, h: 0.3, align: 'center', fontFace: FONT, fontSize: 10, color: '475569' });
  });

  slide.addShape('roundRect', { x: rx, y: 2.45, w: rw, h: 4.5, fill: { color: 'F8FAFC' }, line: { color: 'E2E8F0', width: 0.75 }, rectRadius: 0.1 });
  slide.addText(t('exec.keyMessages'), { x: rx + 0.2, y: 2.55, w: rw - 0.4, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, color: '1E293B' });
  const trend = health.variance > 0 ? t('exec.msgAhead') : health.variance < 0 ? t('exec.msgBehind') : t('exec.msgOnPlan');
  const changes = rows.flatMap((row) => row.changes);
  const movedDays = changes.reduce((sum, c) => sum + Math.max(0, toDayNum(c.newEnd) - toDayNum(c.oldEnd)), 0);
  const upcoming = upcomingItems(rows).length;
  const worst = rows.filter((row) => row.health.rag === 'RED').map((row) => row.project.name);
  const messages = [
    t('exec.msgOverall', { actual: health.actual, plan: health.plan, variance: `${formatVariance(health.variance)} ${trend}` }),
    ...(rows.length > 1 ? [t('exec.msgRag', { green: rag.GREEN, amber: rag.AMBER, red: rag.RED })] : []),
    health.delayed ? t('exec.msgDelayed', { n: health.delayed }) : t('exec.msgNoDelayed'),
    ...(cancelledItems(rows).length ? [t('exec.msgCancelled', { n: cancelledItems(rows).length })] : []),
    ...(changes.length ? [t('exec.msgChanges', { n: changes.length, days: movedDays })] : []),
    ...(upcoming ? [t('exec.msgUpcoming', { n: upcoming })] : []),
    ...(worst.length ? [t('exec.msgWorst', { projects: worst.slice(0, 3).join(', ') })] : []),
  ];
  slide.addText(
    messages.map((text) => ({ text, options: { bullet: { indent: 14 }, breakLine: true } })),
    { x: rx + 0.15, y: 3.0, w: rw - 0.3, h: 3.85, valign: 'top', fontFace: FONT, fontSize: 11.5, color: '334155', paraSpaceAfter: 8, fit: 'shrink' },
  );
}

function addPortfolio(pptx: PptxGenJS, unsorted: Row[], asOf: string) {
  // Worst health first, then the furthest behind plan.
  const order: Record<Rag, number> = { RED: 0, AMBER: 1, GREEN: 2, NONE: 3 };
  const rows = [...unsorted].sort((a, b) => order[a.health.rag] - order[b.health.rag] || a.health.variance - b.health.variance);
  const perSlide = 14;
  for (let start = 0; start < rows.length; start += perSlide) {
    const slide = contentSlide(pptx, t('exec.portfolio'), t('exec.projectsCount', { n: rows.length }), asOf);
    const header = [
      headerCell(t('exec.col.project')), headerCell(t('exec.col.rag'), 'center'), headerCell(t('exec.col.plan'), 'right'),
      headerCell(t('exec.col.actual'), 'right'), headerCell(t('exec.col.variance'), 'right'), headerCell(t('exec.col.delayed'), 'right'),
      headerCell(t('exec.col.slip'), 'right'), headerCell(t('exec.col.finish'), 'center'), headerCell(t('exec.col.pic')),
    ];
    const body = rows.slice(start, start + perSlide).map(({ project, tasks, health }) => {
      const pics = picNames(tasks).length ? picNames(tasks) : project.assignees.map((a) => a.name);
      return [
        cell(project.name, { bold: true }),
        ragPill(health.rag),
        cell(`${health.plan}%`, { align: 'right' }),
        cell(`${health.actual}%`, { align: 'right', bold: true }),
        cell(formatVariance(health.variance), { align: 'right', color: health.variance >= 0 ? '059669' : health.variance >= -5 ? 'D97706' : 'E11D48', bold: true }),
        cell(String(health.delayed), { align: 'right', color: health.delayed ? 'E11D48' : '64748B' }),
        cell(health.maxSlip ? formatSlip(health.maxSlip) : '-', { align: 'right', color: health.maxSlip && health.maxSlip > 0 ? '7C3AED' : '64748B' }),
        cell(health.planEnd ? formatDate(health.planEnd) : '-', { align: 'center' }),
        cell(pics.slice(0, 3).join(', ') + (pics.length > 3 ? ` +${pics.length - 3}` : ''), { color: '475569', fontSize: 9 }),
      ];
    });
    table(slide, [header, ...body], [3.0, 1.35, 0.95, 0.95, 1.05, 0.95, 1.05, 1.3, 1.93], 1.3, 0.38);
  }
}

function addDelayed(pptx: PptxGenJS, rows: Row[], asOf: string) {
  const slide = contentSlide(pptx, t('exec.delayed'), t('exec.delayedSub'), asOf);
  const today = toDayNum(todayStr());
  const items = rows
    .flatMap((row) =>
      row.tasks
        .filter((task) => !task.hasChildren && task.isDelayed)
        .map((task) => ({ row, task, late: today - toDayNum(task.planEnd), reason: row.changes.find((c) => c.taskId === task.id && c.reason)?.reason ?? '' })),
    )
    .sort((a, b) => b.late - a.late);
  if (!items.length) return emptyNote(slide, t('exec.noDelayed'));
  const max = 12;
  const multi = rows.length > 1;
  const header = [
    ...(multi ? [headerCell(t('exec.col.project'))] : []),
    headerCell(t('exec.col.task')), headerCell(t('exec.col.pic')), headerCell(t('exec.col.planEnd'), 'center'),
    headerCell(t('exec.col.daysLate'), 'right'), headerCell(t('exec.col.progress'), 'right'), headerCell(t('exec.col.reason')),
  ];
  const body = items.slice(0, max).map(({ row, task, late, reason }) => [
    ...(multi ? [cell(row.project.name, { color: '475569' })] : []),
    cell(`${task.wbs}  ${task.name}`, { bold: true }),
    cell(owners(task, row.tasks), { color: '475569' }),
    cell(formatDate(task.planEnd), { align: 'center' }),
    cell(String(late), { align: 'right', bold: true, color: 'E11D48' }),
    cell(`${task.progress}%`, { align: 'right' }),
    cell(reason || '-', { color: reason ? '334155' : '94A3B8', fontSize: 9 }),
  ]);
  const colW = multi ? [2.2, 3.0, 1.6, 1.2, 0.95, 0.95, 2.63] : [4.2, 1.9, 1.3, 1.0, 1.0, 3.13];
  table(slide, [header, ...body], colW, 1.3, 0.4);
  if (items.length > max) moreNote(slide, items.length - max);
}

function addChanges(pptx: PptxGenJS, rows: Row[], asOf: string) {
  const slide = contentSlide(pptx, t('exec.changes'), t('exec.changesSub'), asOf);
  const items = rows
    .flatMap((row) => row.changes.map((change) => ({ row, change })))
    .sort((a, b) => String(b.change.createdAt).localeCompare(String(a.change.createdAt)));
  if (!items.length) return emptyNote(slide, t('exec.noChanges'));
  const max = 12;
  const multi = rows.length > 1;
  const header = [
    ...(multi ? [headerCell(t('exec.col.project'))] : []),
    headerCell(t('exec.col.task')), headerCell(t('exec.col.change'), 'center'), headerCell(t('exec.col.shift'), 'right'),
    headerCell(t('exec.col.reason')), headerCell(t('exec.col.by')), headerCell(t('exec.col.when'), 'center'),
  ];
  const body = items.slice(0, max).map(({ row, change }) => {
    const shift = toDayNum(change.newEnd) - toDayNum(change.oldEnd);
    return [
      ...(multi ? [cell(row.project.name, { color: '475569' })] : []),
      cell(change.taskName, { bold: true }),
      cell(`${formatDate(change.oldEnd)} → ${formatDate(change.newEnd)}`, { align: 'center', fontSize: 9 }),
      cell(shift ? formatSlip(shift) : '0', { align: 'right', bold: true, color: shift > 0 ? 'E11D48' : shift < 0 ? '059669' : '64748B' }),
      cell(change.reason || t('history.noReason'), { color: change.reason ? '334155' : '94A3B8', fontSize: 9 }),
      cell(change.user ?? '-', { color: '475569', fontSize: 9 }),
      cell(formatDate(appDateOf(change.createdAt)), { align: 'center', fontSize: 9 }),
    ];
  });
  const colW = multi ? [2.0, 2.5, 2.2, 0.8, 2.83, 1.1, 1.1] : [3.0, 2.3, 0.9, 3.83, 1.3, 1.2];
  table(slide, [header, ...body], colW, 1.3, 0.4);
  if (items.length > max) moreNote(slide, items.length - max);
}

function upcomingItems(rows: Row[]) {
  const today = toDayNum(todayStr());
  return rows
    .flatMap((row) =>
      row.tasks
        .filter((task) => task.status !== 'DONE' && task.status !== 'CANCELLED' && task.level <= 1)
        .filter((task) => {
          const end = toDayNum(task.planEnd);
          return end >= today && end <= today + 28;
        })
        .map((task) => ({ row, task, left: toDayNum(task.planEnd) - today })),
    )
    .sort((a, b) => a.left - b.left);
}

function addUpcoming(pptx: PptxGenJS, rows: Row[], asOf: string) {
  const slide = contentSlide(pptx, t('exec.upcoming'), t('exec.upcomingSub'), asOf);
  const items = upcomingItems(rows);
  if (!items.length) return emptyNote(slide, t('exec.noUpcoming'));
  const max = 12;
  const multi = rows.length > 1;
  const header = [
    ...(multi ? [headerCell(t('exec.col.project'))] : []),
    headerCell(t('exec.col.task')), headerCell(t('exec.col.pic')), headerCell(t('exec.col.due'), 'center'),
    headerCell(t('exec.col.daysLeft'), 'right'), headerCell(t('exec.col.progress'), 'right'), headerCell(t('col.status'), 'center'),
  ];
  const body = items.slice(0, max).map(({ row, task, left }) => {
    const status = displayStatus(task);
    return [
      ...(multi ? [cell(row.project.name, { color: '475569' })] : []),
      cell(`${task.wbs}  ${task.name}`, { bold: task.level === 0 }),
      cell(owners(task, row.tasks), { color: '475569' }),
      cell(formatDate(task.planEnd), { align: 'center' }),
      cell(String(left), { align: 'right', bold: true, color: left <= 7 ? 'D97706' : '334155' }),
      cell(`${task.progress}%`, { align: 'right' }),
      cell(statusLabel(status), { align: 'center', bold: true, color: statusMeta[status].hex, fill: { color: statusMeta[status].lightHex } }),
    ];
  });
  const colW = multi ? [2.4, 3.5, 1.9, 1.3, 1.0, 1.0, 1.43] : [5.0, 2.4, 1.4, 1.1, 1.1, 1.53];
  table(slide, [header, ...body], colW, 1.3, 0.4);
  if (items.length > max) moreNote(slide, items.length - max);
}

function addDecisions(pptx: PptxGenJS, rows: Row[], asOf: string) {
  const slide = contentSlide(pptx, t('exec.decisions'), t('exec.decisionsSub'), asOf);
  const suggestions = rows
    .filter((row) => row.health.rag === 'RED' || row.health.rag === 'AMBER')
    .sort((a, b) => a.health.variance - b.health.variance)
    .slice(0, 3)
    .map(({ project, health }) => ({
      request: health.variance < -5
        ? t('exec.suggestRecovery', { project: project.name, gap: -health.variance })
        : t('exec.suggestDelayed', { project: project.name, n: health.delayed }),
      impact: health.planEnd ? t('exec.suggestImpact', { date: formatDate(health.planEnd) }) : '',
    }));
  const header = [headerCell('#', 'center'), headerCell(t('exec.col.request')), headerCell(t('exec.col.impact')), headerCell(t('exec.col.owner')), headerCell(t('exec.col.needBy'), 'center')];
  const body = Array.from({ length: Math.max(5, suggestions.length) }, (_, i) => {
    const s = suggestions[i];
    return [
      cell(String(i + 1), { align: 'center', color: '64748B' }),
      cell(s?.request ?? '', { bold: !!s }),
      cell(s?.impact ?? '', { color: '475569' }),
      cell(''),
      cell(''),
    ];
  });
  table(slide, [header, ...body], [0.5, 5.2, 3.6, 1.6, 1.63], 1.3, 0.7, 11);
}

function moreNote(slide: PptxGenJS.Slide, n: number) {
  slide.addText(t('exec.more', { n }), { x: MARGIN, y: 6.75, w: CONTENT_W, h: 0.28, align: 'right', fontFace: FONT, fontSize: 9, italic: true, color: '64748B' });
}
