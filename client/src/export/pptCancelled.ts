import type PptxGenJS from 'pptxgenjs';
import type { Task } from '../api/projects';
import { formatDate } from '../lib/format';
import { t } from '../lib/i18n';
import { fitFontSize, lineH, wrapLines } from './pptText';

const FONT = 'Tahoma';
const SLIDE_W = 13.33;
const MARGIN = 0.4;
const CONTENT_W = SLIDE_W - 2 * MARGIN;
const TABLE_Y = 1.72;
const TABLE_BOTTOM = 6.98; // footer line below
const HEADER_ROW_H = 0.44;
const FONT_SIZE = 8.5;

export type CancelledSource = { project: { name: string }; tasks: Task[] };

/**
 * Work that will not be delivered, each with the reason given when it was cancelled. A parent
 * cancelled as a whole is listed once instead of every sub-task it took with it; a parent that is
 * only cancelled because all its sub-tasks are is left out (its sub-tasks are listed).
 */
export function cancelledItems(sources: CancelledSource[]) {
  return sources
    .flatMap((source) => {
      const byId = new Map(source.tasks.map((task) => [task.id, task]));
      const coveredByParent = (task: Task) => {
        const parent = task.parentId !== null ? byId.get(task.parentId) : undefined;
        return parent?.status === 'CANCELLED' && parent.cancelReason !== null && parent.cancelledAt === task.cancelledAt;
      };
      const topic = (task: Task) => source.tasks.find((other) => other.parentId === null && other.wbs === task.wbs.split('.')[0]);
      return source.tasks
        .filter((task) => task.status === 'CANCELLED' && task.cancelReason !== null && !coveredByParent(task))
        .map((task) => ({ source, task, topic: topic(task) }));
    })
    .sort((a, b) => a.source.project.name.localeCompare(b.source.project.name) || wbsOrder(a.task.wbs, b.task.wbs));
}

const wbsOrder = (a: string, b: string) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
  return 0;
};

/** A task's PICs; a parent without its own PIC shows the PICs of the tasks under it. */
function owners(task: Task, all: Task[]) {
  const pool = task.assignees.length ? [task] : all.filter((other) => other.wbs.startsWith(`${task.wbs}.`));
  const names = [...new Set(pool.flatMap((other) => other.assignees.map((a) => a.name)))];
  return names.length ? names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '') : '-';
}

/**
 * "Cancelled work" summary: a count per main topic, then every cancelled item with its reason,
 * over as many slides as it takes. Adds nothing when no work is cancelled.
 */
export function addCancelledSlides(pptx: PptxGenJS, sources: CancelledSource[], footer: string) {
  const items = cancelledItems(sources);
  if (!items.length) return;
  const multi = sources.length > 1;

  // Count per main topic (and project), in plan order.
  const groups = new Map<string, number>();
  for (const { source, task, topic } of items) {
    const key = `${multi ? `${source.project.name} · ` : ''}${topic ? `${topic.wbs} ${topic.name}` : task.wbs}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const summary = [...groups].map(([name, n]) => `${name}: ${n}`).join('   ·   ');
  const summarySize = fitFontSize([{ text: `${t('pptCancelledByTopic')}  ${summary}` }], CONTENT_W - 0.2, 0.36, 9, 5.5);

  const colW = multi ? [1.7, 2.0, 2.6, 1.4, 0.95, 0.75, 1.0, 2.13] : [2.4, 3.1, 1.6, 1.0, 0.8, 1.0, 2.63];
  const textCol = multi ? 2 : 1;
  // Full text in every cell (never cut with …, Oat): rows grow with their text, so each slide takes
  // as many rows as fit above the footer.
  const cells = items.map(({ source, task, topic }) => ({
    project: source.project.name,
    topic: topic ? `${topic.wbs}  ${topic.name}` : '-',
    task: `${task.wbs}  ${task.name}`,
    owners: owners(task, source.tasks),
    reason: [task.cancelReason, task.remark].filter(Boolean).join(' · ') || '-',
  }));
  const rowH = (i: number) => {
    const c = cells[i];
    const lines = Math.max(
      ...(multi ? [wrapLines(c.project, colW[0] - 0.12, FONT_SIZE)] : []),
      wrapLines(c.topic, colW[textCol - 1] - 0.12, FONT_SIZE, true),
      wrapLines(c.task, colW[textCol] - 0.12, FONT_SIZE, true),
      wrapLines(c.owners, colW[textCol + 1] - 0.12, FONT_SIZE),
      wrapLines(c.reason, colW[colW.length - 1] - 0.12, FONT_SIZE),
    );
    return Math.max(0.44, lines * lineH(FONT_SIZE) + 0.1);
  };
  const pageStarts: number[] = [];
  for (let i = 0, used = Infinity; i < items.length; i++) {
    const h = rowH(i);
    if (used + h > TABLE_BOTTOM - TABLE_Y - HEADER_ROW_H) {
      pageStarts.push(i);
      used = 0;
    }
    used += h;
  }
  const pages = pageStarts.length;
  for (let page = 0; page < pages; page++) {
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    slide.addShape('rect', { x: 0, y: 0, w: SLIDE_W, h: 0.95, fill: { color: '1E293B' }, line: { type: 'none' } });
    slide.addShape('rect', { x: 0, y: 0.95, w: SLIDE_W, h: 0.05, fill: { color: '78716C' }, line: { type: 'none' } });
    slide.addText(`⊘ ${t('exec.cancelled')}${pages > 1 ? ` (${page + 1}/${pages})` : ''}`, {
      x: MARGIN, y: 0.1, w: 9.5, h: 0.5, fontFace: FONT, fontSize: 22, bold: true, color: 'FFFFFF',
    });
    slide.addText(t('exec.cancelledSub'), { x: MARGIN, y: 0.56, w: 9.5, h: 0.3, fontFace: FONT, fontSize: 10, color: 'CBD5E1' });
    slide.addText(t('pptCancelledTotal', { n: items.length }), {
      x: SLIDE_W - MARGIN - 3, y: 0.2, w: 3, h: 0.55, align: 'right', valign: 'middle', fontFace: FONT, fontSize: 20, bold: true, color: 'FCA5A5',
    });

    // Where the cancelled work sits: count per main topic
    slide.addText(
      [
        { text: `${t('pptCancelledByTopic')}  `, options: { bold: true, color: '57534E' } },
        { text: summary, options: { color: '44403C' } },
      ],
      { x: MARGIN, y: 1.15, w: CONTENT_W, h: 0.42, valign: 'middle', fontFace: FONT, fontSize: summarySize, fill: { color: 'FAFAF9' }, line: { color: 'E7E5E4', width: 0.75 }, margin: 6 },
    );

    const header = [
      ...(multi ? [t('exec.col.project')] : []),
      t('milestone.mainTopic'), t('exec.col.task'), t('exec.col.pic'), t('exec.col.planEnd'), t('exec.col.progress'), t('exec.col.cancelledOn'), t('exec.col.cancelReason'),
    ].map((text, i, all) => ({
      text,
      options: { bold: true, color: 'FFFFFF', fill: { color: '57534E' }, align: (i >= all.length - 4 && i < all.length - 1 ? 'center' : 'left') as PptxGenJS.HAlign, valign: 'middle' as const },
    }));
    const first = pageStarts[page];
    const last = pageStarts[page + 1] ?? items.length;
    const pageItems = items.slice(first, last);
    const body = pageItems.map(({ source, task, topic }, i) => {
      const text = cells[first + i];
      // Project and main topic only where they change, so the rows read as groups.
      const prev = pageItems[i - 1];
      const sameProject = prev?.source === source;
      const sameTopic = sameProject && prev?.topic === topic;
      const fill = i % 2 === 1 ? { fill: { color: 'FAFAF9' } } : {};
      const c = (text: string, opts: PptxGenJS.TableCellProps = {}): PptxGenJS.TableCell => ({ text, options: { valign: 'middle', ...fill, ...opts } });
      return [
        ...(multi ? [c(sameProject ? '' : text.project, { color: '475569' })] : []),
        c(sameTopic ? '' : text.topic, { color: '475569', bold: true }),
        c(text.task, { bold: true, color: '57534E' }),
        c(text.owners, { color: '475569' }),
        c(formatDate(task.planEnd), { align: 'center' }),
        c(`${task.progress}%`, { align: 'center' }),
        c(task.cancelledAt ? formatDate(task.cancelledAt.slice(0, 10)) : '-', { align: 'center' }),
        c(text.reason, { color: 'B91C1C' }),
      ];
    });
    slide.addTable([header, ...body], {
      x: MARGIN, y: TABLE_Y, w: CONTENT_W, colW, rowH: [HEADER_ROW_H, ...pageItems.map((_, i) => rowH(first + i))], fontFace: FONT, fontSize: FONT_SIZE, color: '1E293B',
      border: { type: 'solid', pt: 0.5, color: 'E7E5E4' }, margin: [0.03, 0.06, 0.03, 0.06], autoPage: false,
    });

    slide.addShape('line', { x: MARGIN, y: 7.08, w: CONTENT_W, h: 0, line: { color: 'E2E8F0', width: 0.75 } });
    slide.addText(footer, { x: MARGIN, y: 7.1, w: 8, h: 0.28, fontFace: FONT, fontSize: 8, color: '94A3B8' });
    slide.slideNumber = { x: SLIDE_W - MARGIN - 0.6, y: 7.1, w: 0.6, h: 0.28, fontFace: FONT, fontSize: 8, color: '94A3B8', align: 'right' };
  }
}
