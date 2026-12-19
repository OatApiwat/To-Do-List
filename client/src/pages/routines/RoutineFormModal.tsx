import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createRoutine, previewRoutine, updateRoutine, type Routine, type RoutineInput } from '../../api/routines';
import { listPics } from '../../api/settings';
import { Button } from '../../components/ui/Button';
import { CheckboxList } from '../../components/ui/CheckboxList';
import { DateField } from '../../components/ui/DateInput';
import { Modal } from '../../components/ui/Modal';
import { SelectField } from '../../components/ui/SelectField';
import { TextField } from '../../components/ui/TextField';
import { todayStr } from '../../lib/dates';
import { formatDate } from '../../lib/format';
import { t } from '../../lib/i18n';
import { weekdayNames, weekdayOrder } from '../../lib/routineText';
import { useSaveMutation } from '../../lib/useCrud';
import { useAuthStore } from '../../stores/authStore';

/** What the user picks; quarterly is stored as monthly every 3 months. */
type Mode = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';
const modes: Mode[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'];

type Props = { open: boolean; routine?: Routine; onClose: () => void };

function emptyForm(myPicId: number | undefined): RoutineInput {
  return {
    name: '',
    description: '',
    isActive: true,
    frequency: 'WEEKLY',
    interval: 1,
    weekdays: [5],
    monthDay: 0,
    workdaysOnly: true,
    startDate: todayStr(),
    endDate: null,
    assigneeIds: myPicId ? [myPicId] : [],
  };
}

export function RoutineFormModal({ open, routine, onClose }: Props) {
  const me = useAuthStore((s) => s.user)!;
  const { data: pics = [] } = useQuery({ queryKey: ['pics'], queryFn: listPics, enabled: open });
  const myPicId = pics.find((p) => p.user?.id === me.id)?.id;
  const [form, setForm] = useState<RoutineInput>(() => emptyForm(undefined));
  const [mode, setMode] = useState<Mode>('WEEKLY');

  useEffect(() => {
    if (!open) return;
    if (routine) {
      setForm({
        name: routine.name,
        description: routine.description ?? '',
        isActive: routine.isActive,
        frequency: routine.frequency,
        interval: routine.interval,
        weekdays: routine.weekdays,
        monthDay: routine.monthDay ?? 0,
        workdaysOnly: routine.workdaysOnly,
        startDate: routine.startDate,
        endDate: routine.endDate,
        assigneeIds: routine.assignees.map((a) => a.id),
      });
      setMode(routine.frequency === 'MONTHLY' && routine.interval === 3 ? 'QUARTERLY' : routine.frequency);
    } else {
      setForm(emptyForm(myPicId));
      setMode('WEEKLY');
    }
    // myPicId only fills the default for a new routine once the PIC list arrives.
  }, [open, routine, myPicId]);

  function changeMode(next: Mode) {
    setMode(next);
    const frequency = next === 'QUARTERLY' ? 'MONTHLY' : next;
    setForm((f) => ({
      ...f,
      frequency,
      interval: next === 'QUARTERLY' ? 3 : f.frequency === frequency ? f.interval : 1,
      weekdays: f.weekdays.length ? f.weekdays : [new Date(`${f.startDate}T00:00:00Z`).getUTCDay()],
      monthDay: f.monthDay ?? 0,
    }));
  }

  const ruleValid =
    (form.frequency !== 'WEEKLY' || form.weekdays.length > 0) && !!form.startDate && (!form.endDate || form.endDate >= form.startDate) && form.interval >= 1;
  const rule = { frequency: form.frequency, interval: form.interval, weekdays: form.weekdays, monthDay: form.frequency === 'MONTHLY' ? form.monthDay : null, workdaysOnly: form.workdaysOnly, startDate: form.startDate, endDate: form.endDate };
  const preview = useQuery({
    queryKey: ['routinePreview', rule],
    queryFn: () => previewRoutine(rule),
    enabled: open && ruleValid,
    staleTime: 60_000,
  });

  const save = useSaveMutation(
    (f: RoutineInput) => {
      const input = { ...f, description: f.description || null, monthDay: f.frequency === 'MONTHLY' ? f.monthDay : null };
      return routine ? updateRoutine(routine.id, input) : createRoutine(input);
    },
    [['routines'], ['daily-tasks']],
    onClose,
  );

  const names = weekdayNames();
  const unitKey = form.frequency === 'DAILY' ? 'routine.unit.days' : form.frequency === 'WEEKLY' ? 'routine.unit.weeks' : 'routine.unit.months';
  const picOptions = pics
    .filter((p) => p.isActive || form.assigneeIds.includes(p.id))
    // Regular users run routines for themselves; managers can assign anyone.
    .filter((p) => me.role !== 'USER' || p.id === myPicId || form.assigneeIds.includes(p.id))
    .map((p) => ({ value: p.id, label: p.name, hint: p.departments.map((d) => d.name).join(', ') }));

  return (
    <Modal
      open={open}
      title={routine ? t('routine.edit') : t('routine.new')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={() => save.mutate(form)} disabled={save.isPending || !form.name.trim() || !ruleValid}>{t('save')}</Button>
        </>
      }
    >
      <TextField label={t('routine.name')} name="routineName" placeholder={t('routine.namePlaceholder')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">{t('description')}</span>
        <textarea
          rows={2}
          className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          value={form.description ?? ''}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </label>

      <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3">
        <div className="grid grid-cols-2 gap-3">
          <SelectField label={t('routine.repeat')} name="mode" value={mode} onChange={(e) => changeMode(e.target.value as Mode)}>
            {modes.map((m) => (
              <option key={m} value={m}>{t(`routine.mode.${m}` as const)}</option>
            ))}
          </SelectField>
          {mode !== 'QUARTERLY' && (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">{t('routine.every')}</span>
              <span className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={52}
                  name="interval"
                  className="w-20 rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  value={form.interval}
                  onChange={(e) => setForm({ ...form, interval: Math.max(1, Math.min(52, Number(e.target.value) || 1)) })}
                />
                <span className="text-slate-600">{t(unitKey)}</span>
              </span>
            </label>
          )}
        </div>

        {form.frequency === 'WEEKLY' && (
          <div className="text-sm">
            <div className="mb-1 font-medium text-slate-700">{t('routine.onDays')}</div>
            <div className="flex flex-wrap gap-1.5">
              {weekdayOrder.map((d) => {
                const on = form.weekdays.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setForm({ ...form, weekdays: on ? form.weekdays.filter((x) => x !== d) : [...form.weekdays, d] })}
                    className={`min-w-11 rounded-full border px-3 py-1 text-xs font-medium ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-indigo-300'}`}
                  >
                    {names[d]}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {form.frequency === 'MONTHLY' && (
          <SelectField label={t('routine.onDayOfMonth')} name="monthDay" value={form.monthDay ?? 0} onChange={(e) => setForm({ ...form, monthDay: Number(e.target.value) })}>
            <option value={0}>{t('routine.lastDayOption')}</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>{t('routine.text.day', { day: d })}</option>
            ))}
          </SelectField>
        )}

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={form.workdaysOnly} onChange={(e) => setForm({ ...form, workdaysOnly: e.target.checked })} />
          <span>{form.frequency === 'DAILY' ? t('routine.workdaysOnly') : t('routine.shiftToWorkday')}</span>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <DateField label={t('routine.startDate')} name="startDate" value={form.startDate} onChange={(startDate) => setForm({ ...form, startDate })} />
          <DateField label={t('routine.endDateOptional')} name="endDate" value={form.endDate ?? ''} min={form.startDate} onChange={(endDate) => setForm({ ...form, endDate: endDate || null })} />
        </div>

        <div className="text-xs text-slate-600">
          <span className="font-medium">{t('routine.nextDates')}</span>{' '}
          {!ruleValid ? (
            <span className="text-rose-600">{t('routine.pickDays')}</span>
          ) : preview.data?.length ? (
            preview.data.map((d) => formatDate(d)).join(' · ')
          ) : preview.isLoading ? (
            '…'
          ) : (
            '-'
          )}
        </div>
      </div>

      <CheckboxList
        label={t('routine.assignees')}
        options={picOptions}
        value={form.assigneeIds}
        onChange={(assigneeIds) => setForm({ ...form, assigneeIds })}
        emptyText={t('noPicsAskAdmin')}
      />
      <p className="-mt-2 text-xs text-slate-500">{t('routine.assigneesHint')}</p>

      {routine && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
          {t('routine.active')}
        </label>
      )}
    </Modal>
  );
}
