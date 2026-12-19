import { DateField } from '../../components/ui/DateInput';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { createHoliday, deleteHoliday, listHolidays } from '../../api/settings';
import type { Holiday, HolidayRepeat } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { SelectField } from '../../components/ui/SelectField';
import { Badge, LinkButton, Table } from '../../components/ui/Table';
import { TextField } from '../../components/ui/TextField';
import { formatDate } from '../../lib/format';
import { locale, t } from '../../lib/i18n';
import { confirmAction } from '../../lib/notify';
import { useSaveMutation } from '../../lib/useCrud';

const repeats: HolidayRepeat[] = ['NONE', 'WEEKLY', 'YEARLY'];

/** "Every Sunday" / "Every year on 13 Apr" / "One day", from the holiday's first date. */
function repeatText(h: Holiday): string {
  const date = new Date(`${h.date}T00:00:00Z`);
  if (h.repeat === 'WEEKLY') {
    return t('repeatEveryWeek', { weekday: new Intl.DateTimeFormat(locale(), { weekday: 'long', timeZone: 'UTC' }).format(date) });
  }
  if (h.repeat === 'YEARLY') {
    return t('repeatEveryYear', { day: new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date) });
  }
  return t('holidayOnce');
}

export function HolidaysTab() {
  const { data: holidays = [] } = useQuery({ queryKey: ['holidays'], queryFn: listHolidays });
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const [repeat, setRepeat] = useState<HolidayRepeat>('NONE');
  const [repeatUntil, setRepeatUntil] = useState('');
  const invalidate = [['holidays'], ['project'], ['projects']];
  const add = useSaveMutation(createHoliday, invalidate, () => {
    setDate('');
    setName('');
    setRepeat('NONE');
    setRepeatUntil('');
  });
  const remove = useSaveMutation((id: number) => deleteHoliday(id), invalidate, undefined, 'toast.deleted');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    add.mutate({ date, name: name || null, repeat, repeatUntil: repeat !== 'NONE' && repeatUntil ? repeatUntil : null });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">{t('holidaysHint')}</p>
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="w-44">
          <DateField label={t('date')} name="date" required value={date} onChange={setDate} />
        </div>
        <div className="min-w-48 flex-1">
          <TextField label={t('holidayName')} name="holidayName" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="w-48">
          <SelectField label={t('repeat')} name="repeat" value={repeat} onChange={(e) => setRepeat(e.target.value as HolidayRepeat)}>
            {repeats.map((r) => (
              <option key={r} value={r}>{t(`repeat.${r}` as const)}</option>
            ))}
          </SelectField>
        </div>
        {repeat !== 'NONE' && (
          <div className="w-52 animate-fade-in">
            <DateField label={t('repeatUntil')} name="repeatUntil" min={date || undefined} value={repeatUntil} onChange={setRepeatUntil} />
          </div>
        )}
        <Button type="submit" disabled={add.isPending}>{t('addHoliday')}</Button>
      </form>
      <Table
        head={
          <tr>
            <th className="px-4 py-2">{t('date')}</th>
            <th className="px-4 py-2">{t('name')}</th>
            <th className="px-4 py-2">{t('repeat')}</th>
            <th className="px-4 py-2 text-right">{t('manage')}</th>
          </tr>
        }
      >
        {holidays.length === 0 && (
          <tr>
            <td colSpan={4} className="px-4 py-6 text-center text-slate-400">{t('noHolidays')}</td>
          </tr>
        )}
        {holidays.map((h) => (
          <tr key={h.id}>
            <td className="px-4 py-2">{formatDate(h.date)}</td>
            <td className="px-4 py-2">{h.name ?? '-'}</td>
            <td className="px-4 py-2">
              {h.repeat === 'NONE' ? (
                <span className="text-slate-400">{repeatText(h)}</span>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone="blue">↻ {repeatText(h)}</Badge>
                  <span className="text-xs text-slate-500">
                    {h.repeatUntil
                      ? t('repeatRange', { from: formatDate(h.date), until: formatDate(h.repeatUntil) })
                      : t('repeatOpen', { from: formatDate(h.date) })}
                  </span>
                </span>
              )}
            </td>
            <td className="px-4 py-2 text-right">
              <LinkButton
                danger
                onClick={async () =>
                  (await confirmAction({ text: t('confirmDeleteHoliday', { date: formatDate(h.date) }), confirmText: t('delete'), danger: true })) &&
                  remove.mutate(h.id)
                }
              >
                {t('delete')}
              </LinkButton>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
