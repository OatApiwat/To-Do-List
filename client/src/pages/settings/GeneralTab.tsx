import { useQuery } from '@tanstack/react-query';
import { getAppSettings, updateAppSettings } from '../../api/settings';
import { t } from '../../lib/i18n';
import { toastSuccess } from '../../lib/notify';
import { useSaveMutation } from '../../lib/useCrud';

/** App-wide switches (admin only). */
export function GeneralTab() {
  const { data: settings } = useQuery({ queryKey: ['appSettings'], queryFn: getAppSettings });
  const save = useSaveMutation(updateAppSettings, [['appSettings'], ['publicSettings']], () => toastSuccess(t('toast.saved')));

  return (
    <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4"
          checked={settings?.allowRegistration ?? true}
          disabled={!settings || save.isPending}
          onChange={(e) => save.mutate({ allowRegistration: e.target.checked })}
        />
        <span>
          <span className="block text-sm font-medium text-slate-800">{t('allowRegistration')}</span>
          <span className="block text-xs text-slate-500">{t('allowRegistrationHint')}</span>
        </span>
      </label>
    </div>
  );
}
