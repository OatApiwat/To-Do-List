import { DateField } from '../../components/ui/DateInput';
import { t } from '../../lib/i18n';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getPlanHistory, type Task, type TaskInput } from '../../api/projects';
import { formatDate, formatDateTime, formatSlip } from '../../lib/format';
import type { Pic } from '../../api/types';
import { AttachmentList } from '../../components/tasks/Attachments';
import { BaselineHistory } from '../../components/tasks/BaselineHistory';
import { Button } from '../../components/ui/Button';
import { CheckboxList } from '../../components/ui/CheckboxList';
import { Modal } from '../../components/ui/Modal';
import { TextField } from '../../components/ui/TextField';
import { toDayNum, todayStr } from '../../lib/dates';
import { confirmAction } from '../../lib/notify';
import { cancelReasonText } from '../../lib/taskStatus';

export type TaskFormTarget = { mode: 'create'; parent: Task | null } | { mode: 'edit'; task: Task };

type Props = {
  target: TaskFormTarget | null;
  projectId: number;
  pics: Pic[];
  canManage: boolean;
  saving: boolean;
  onClose: () => void;
  onSubmit: (input: TaskInput) => void;
};

type Form = Required<Omit<TaskInput, 'parentId' | 'reason'>>;

/** Plans longer than this (about 3 years) are probably a typo, so the user is asked to confirm. */
const LONG_SPAN_DAYS = 3 * 366;

export function TaskFormModal({ target, projectId, pics, canManage, saving, onClose, onSubmit }: Props) {
  const [form, setForm] = useState<Form>({ name: '', planStart: '', planEnd: '', actualStart: null, actualEnd: null, progress: 0, assigneeIds: [], remark: '' });

  useEffect(() => {
    if (!target) return;
    if (target.mode === 'edit') {
      const t = target.task;
      setForm({
        name: t.name,
        planStart: t.planStart,
        planEnd: t.planEnd,
        actualStart: t.actualStart,
        actualEnd: t.actualEnd,
        progress: t.progress,
        assigneeIds: t.assignees.map((a) => a.id),
        remark: t.remark ?? '',
      });
    } else {
      const start = target.parent?.planStart ?? todayStr();
      setForm({
        name: '',
        planStart: start,
        planEnd: target.parent?.planEnd ?? start,
        actualStart: null,
        actualEnd: null,
        progress: 0,
        assigneeIds: target.parent?.assignees.map((a) => a.id) ?? [],
        remark: '',
      });
    }
  }, [target]);

  if (!target) return null;
  const isParent = target.mode === 'edit' && target.task.hasChildren;
  const progressOnly = !canManage;
  const cancelled = target.mode === 'edit' && target.task.status === 'CANCELLED';
  // Only send the remark when it changed (empty clears it).
  const remarkInput = () => {
    const remark = form.remark?.trim() || null;
    return target.mode === 'edit' && remark === target.task.remark ? {} : { remark };
  };
  const title =
    target.mode === 'edit' ? t('editTaskTitle', { wbs: target.task.wbs }) : target.parent ? t('addSubtaskTitle', { wbs: target.parent.wbs, name: target.parent.name }) : t('addRootTask');

  async function submit() {
    if (progressOnly) return onSubmit({ ...(cancelled ? {} : { progress: form.progress }), ...remarkInput() });
    // Catch year typos (2062 for 2026): such a span also makes the Gantt very wide and slow.
    if (!isParent && toDayNum(form.planEnd) - toDayNum(form.planStart) > LONG_SPAN_DAYS) {
      const ok = await confirmAction({ text: t('longSpanConfirm', { from: formatDate(form.planStart), to: formatDate(form.planEnd) }), confirmText: t('save') });
      if (!ok) return;
    }
    const input: TaskInput = { name: form.name, assigneeIds: form.assigneeIds, ...remarkInput() };
    if (!isParent) {
      Object.assign(input, { planStart: form.planStart, planEnd: form.planEnd }, cancelled ? {} : { progress: form.progress });
      // Only send actual dates the user changed, so the server can still auto-fill them from progress.
      if (target!.mode === 'edit' && !cancelled) {
        if ((form.actualStart || null) !== target!.task.actualStart) input.actualStart = form.actualStart || null;
        if ((form.actualEnd || null) !== target!.task.actualEnd) input.actualEnd = form.actualEnd || null;
      }
    }
    if (target!.mode === 'create') input.parentId = target!.parent?.id ?? null;
    onSubmit(input);
  }

  const invalidDates = !isParent && form.planEnd < form.planStart;

  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      width="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={submit} disabled={saving || !form.name.trim() || invalidDates}>{t('save')}</Button>
        </>
      }
    >
      <TextField label={t('taskName')} name="taskName" value={form.name} disabled={progressOnly} autoFocus onChange={(e) => setForm({ ...form, name: e.target.value })} />
      {cancelled && target.mode === 'edit' && (
        <div className="rounded-md border border-stone-300 bg-stone-100 px-3 py-2 text-xs text-stone-700">
          <div className="font-semibold">{t('cancel.bannerTitle', { by: target.task.cancelledBy ?? '-', date: formatDateTime(target.task.cancelledAt) })}</div>
          <div className="mt-0.5">{cancelReasonText(target.task)}</div>
          <div className="mt-1 text-stone-500">{t('cancel.bannerHint')}</div>
        </div>
      )}
      {isParent && (
        <p className="rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-800">
          {t('parentDerivedHint')}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <DateField label={t('planStart')} name="planStart" required value={form.planStart} disabled={isParent || progressOnly} onChange={(planStart) => setForm({ ...form, planStart })} />
        <DateField label={t('planEnd')} name="planEnd" required min={form.planStart || undefined} value={form.planEnd} disabled={isParent || progressOnly} onChange={(planEnd) => setForm({ ...form, planEnd })} />
      </div>
      {invalidDates && <p className="text-xs text-red-600">{t('endBeforeStart')}</p>}
      <label className="block text-sm">
        <span className="mb-1 flex justify-between font-medium text-slate-700">
          <span>{t('col.progress')}</span>
          <span className="tabular-nums">{form.progress}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          className="w-full"
          value={form.progress}
          disabled={isParent || cancelled}
          onChange={(e) => setForm({ ...form, progress: Number(e.target.value) })}
        />
        <span className="text-xs text-slate-500">{t('actualAutoHint')}</span>
      </label>
      {target.mode === 'edit' && !isParent && canManage && !cancelled && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <DateField label={t('actualStartManual')} name="actualStart" max={todayStr()} value={form.actualStart ?? ''} onChange={(value) => setForm({ ...form, actualStart: value || null })} />
          <DateField label={t('actualEnd')} name="actualEnd" min={form.actualStart || undefined} max={todayStr()} value={form.actualEnd ?? ''} onChange={(value) => setForm({ ...form, actualEnd: value || null })} />
        </div>
      )}
      {!progressOnly && (
        <CheckboxList
          label={t('tab.pics')}
          options={pics.filter((p) => p.isActive || form.assigneeIds.includes(p.id)).map((p) => ({ value: p.id, label: p.name, hint: p.departments.map((d) => d.name).join(', ') }))}
          value={form.assigneeIds}
          onChange={(assigneeIds) => setForm({ ...form, assigneeIds })}
          emptyText={t('noPics')}
        />
      )}
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">{t('remark.label')}</span>
        <textarea
          name="remark"
          rows={3}
          maxLength={1000}
          placeholder={t('remark.placeholder')}
          className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          value={form.remark ?? ''}
          onChange={(e) => setForm({ ...form, remark: e.target.value })}
        />
      </label>
      {target.mode === 'edit' ? (
        <AttachmentList task={target.task} canAttach canManage={canManage} />
      ) : (
        <p className="text-xs text-slate-400">📎 {t('attach.saveFirst')}</p>
      )}
      {target.mode === 'edit' && <BaselineHistory task={target.task} projectId={projectId} canManage={canManage} />}
      {target.mode === 'edit' && <PlanHistory task={target.task} />}
    </Modal>
  );
}

/** Baseline vs current plan and every recorded plan change (newest first) with its reason. */
function PlanHistory({ task }: { task: Task }) {
  const { data: changes = [], isLoading } = useQuery({ queryKey: ['plan-history', task.id], queryFn: () => getPlanHistory(task.id) });
  return (
    <details className="group rounded-lg border border-slate-200" open={changes.length > 0}>
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-sm font-medium text-slate-700">
        <span>
          {t('history.title')} <span className="text-xs font-normal text-slate-400">({changes.length})</span>
        </span>
        <span className="text-xs text-slate-400 transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="space-y-2 border-t border-slate-100 px-3 py-2 text-xs">
        {task.baselineStart && (
          <div className="flex items-center justify-between rounded-md bg-violet-50 px-2 py-1.5 text-violet-800">
            <span>{t('baseline.short', { from: formatDate(task.baselineStart), to: formatDate(task.baselineEnd) })}</span>
            <span className="font-semibold">{formatSlip(task.slipDays)}</span>
          </div>
        )}
        {isLoading && <p className="text-slate-400">{t('loading')}</p>}
        {!isLoading && changes.length === 0 && <p className="text-slate-400">{t('history.empty')}</p>}
        <ol className="space-y-2">
          {changes.map((c) => (
            <li key={c.id} className="border-l-2 border-violet-300 pl-2">
              <div className="flex flex-wrap justify-between gap-x-2 text-slate-500">
                <span>{formatDateTime(c.createdAt)}</span>
                {c.user && <span>{t('history.by', { user: c.user })}</span>}
              </div>
              <div className="tabular-nums text-slate-700">
                <span className="text-slate-400 line-through">{formatDate(c.oldStart)} – {formatDate(c.oldEnd)}</span>
                {' → '}
                <span className="font-medium">{formatDate(c.newStart)} – {formatDate(c.newEnd)}</span>
              </div>
              <div className={c.reason ? 'text-slate-600' : 'italic text-slate-400'}>{c.reason ?? t('history.noReason')}</div>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}
