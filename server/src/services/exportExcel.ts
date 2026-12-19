import ExcelJS from 'exceljs';
import { translate, type Lang, type MessageKey } from '../lib/i18n.js';
import { APP_TIMEZONE, toDateStr, todayUtc } from '../lib/dates.js';
import type { SerializedTask } from './taskService.js';

const statusFill: Record<string, string> = {
  DONE: 'FFDCFCE7',
  DONE_LATE: 'FFFEF3C7',
  DONE_PARTIAL: 'FFCCFBF1',
  DELAYED: 'FFFEE2E2',
  IN_PROGRESS: 'FFDBEAFE',
  NOT_STARTED: 'FFF1F5F9',
  CANCELLED: 'FFE5E7EB',
};

function displayStatus(task: SerializedTask) {
  // A parent finished with some sub-tasks cancelled is done, but not delivered in full.
  if (task.status === 'DONE' && task.cancelledBelow) return 'DONE_PARTIAL';
  // Finished after the (possibly moved) plan end counts as "done late".
  if (task.status === 'DONE') return task.actualEnd && task.actualEnd > task.planEnd ? 'DONE_LATE' : 'DONE';
  return task.isDelayed ? 'DELAYED' : task.status;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Started, not finished and not cancelled: its actual time runs to today. */
const ongoing = (task: SerializedTask) => Boolean(task.actualStart) && !task.actualEnd && task.status !== 'CANCELLED';

/** Remark column: why a task was cancelled, then the task's own remark. */
/** Sub-tasks column: a parent counts its direct sub-tasks by every status; a task says its own status. */
function subTaskText(task: SerializedTask, lang: Lang) {
  const c = task.subTasks;
  if (task.hasChildren) {
    if (!c) return '';
    return (['done', 'doneLate', 'delayed', 'inProgress', 'notStarted', 'cancelled', 'cancelledDeeper'] as const)
      .filter((key) => c[key] > 0)
      .map((key) => translate(`xls.auto.${key}`, lang, { n: c[key] }))
      .join(', ');
  }
  if (task.status === 'DONE') {
    const late = task.actualEnd ? daysBetween(task.planEnd, task.actualEnd) : 0;
    return late > 0 ? translate('xls.auto.completedLate', lang, { n: late }) : translate('xls.auto.completed', lang);
  }
  if (task.isDelayed) return translate('xls.auto.delayedDays', lang, { n: daysBetween(task.planEnd, toDateStr(todayUtc())) });
  if (task.status === 'IN_PROGRESS') return translate('xls.auto.leafInProgress', lang);
  if (task.status === 'NOT_STARTED') return translate('xls.auto.leafNotStarted', lang);
  return translate('status.CANCELLED', lang);
}

/** Remark column: this row's own notes only, the cancel reason, the remark people typed, then attached file names (Oat). */
function remarkText(task: SerializedTask, lang: Lang, files: string[] = []) {
  const parts: string[] = [];
  // A parent closed because sub-tasks were cancelled has no reason of its own: its sub-task counts explain it.
  if (task.status === 'CANCELLED' && (task.cancelReason || !task.hasChildren)) {
    parts.push(`${translate('xls.cancelled', lang)}: ${task.cancelReason ?? '-'}`);
  }
  if (task.remark) parts.push(task.remark);
  if (files.length) parts.push(`${translate('xls.files', lang)}: ${files.join(', ')}`);
  return parts.join('\n');
}

/** Builds the task table (plan vs actual) as an .xlsx workbook. */
export async function buildTasksWorkbook(projectName: string, tasks: SerializedTask[], lang: Lang, files = new Map<number, string[]>()): Promise<Buffer> {
  const tr = (key: MessageKey) => translate(key, lang);
  const toDate = (value: string | null) => (value ? new Date(`${value}T00:00:00Z`) : null);

  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(tr('xls.sheet'), {
    views: [{ state: 'frozen', ySplit: 4, xSplit: 2 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  sheet.getCell('A1').value = `${tr('xls.project')}: ${projectName}`;
  sheet.getCell('A1').font = { bold: true, size: 14 };
  sheet.getCell('A2').value = `${tr('xls.exportedAt')}: ${new Date().toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: APP_TIMEZONE })}`;
  sheet.getCell('A2').font = { color: { argb: 'FF64748B' } };

  const columns: { key: MessageKey; width: number }[] = [
    { key: 'xls.no', width: 9 },
    { key: 'xls.task', width: 44 },
    { key: 'xls.pic', width: 24 },
    { key: 'xls.department', width: 22 },
    { key: 'xls.planStart', width: 13 },
    { key: 'xls.planEnd', width: 13 },
    { key: 'xls.workingDays', width: 12 },
    { key: 'xls.actualStart', width: 13 },
    { key: 'xls.actualEnd', width: 13 },
    { key: 'xls.progress', width: 12 },
    { key: 'xls.status', width: 14 },
    { key: 'xls.baselineStart', width: 14 },
    { key: 'xls.baselineEnd', width: 14 },
    { key: 'xls.slip', width: 12 },
    { key: 'xls.subTasks', width: 34 },
    { key: 'xls.remark', width: 40 },
  ];
  columns.forEach((c, i) => (sheet.getColumn(i + 1).width = c.width));

  const header = sheet.getRow(4);
  header.values = columns.map((c) => tr(c.key));
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.alignment = { vertical: 'middle' };
  header.height = 20;
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  });

  for (const task of tasks) {
    const status = displayStatus(task);
    const row = sheet.addRow([
      task.wbs,
      task.name,
      task.assignees.map((a) => a.name).join(', '),
      [...new Set(task.assignees.flatMap((a) => a.departments.map((d) => d.name)))].join(', '),
      toDate(task.planStart),
      toDate(task.planEnd),
      task.workingDays,
      toDate(task.actualStart),
      // Unfinished work runs to today (marked in italics with a note).
      ongoing(task) ? todayUtc() : toDate(task.actualEnd),
      task.progress / 100,
      translate(`status.${status}`, lang),
      toDate(task.baselineStart),
      toDate(task.baselineEnd),
      task.slipDays,
      subTaskText(task, lang),
      remarkText(task, lang, files.get(task.id)),
    ]);
    row.getCell(2).alignment = { indent: task.level * 2 };
    if (task.hasChildren) row.font = { bold: true };
    if (task.status === 'CANCELLED') row.font = { ...row.font, strike: true, color: { argb: 'FF6B7280' } };
    row.getCell(15).alignment = { wrapText: true, vertical: 'top' };
    row.getCell(16).alignment = { wrapText: true, vertical: 'top' };
    if (ongoing(task)) {
      row.getCell(9).font = { ...row.font, italic: true, color: { argb: 'FF2563EB' } };
      row.getCell(9).note = translate('xls.ongoingNote', lang);
    }
    row.getCell(16).font = { color: { argb: task.status === 'CANCELLED' ? 'FFB91C1C' : 'FF334155' } };
    [5, 6, 8, 9, 12, 13].forEach((col) => (row.getCell(col).numFmt = 'dd/mm/yyyy'));
    row.getCell(10).numFmt = '0%';
    row.getCell(11).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusFill[status] } };
    row.getCell(14).numFmt = '+0;-0;0';
    if (task.slipDays) row.getCell(14).font = { bold: true, color: { argb: task.slipDays > 0 ? 'FFDC2626' : 'FF059669' } };
  }

  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + tasks.length, column: columns.length } };
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
