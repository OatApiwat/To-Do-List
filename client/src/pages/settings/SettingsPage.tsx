import { t } from '../../lib/i18n';
import { useUiStore } from '../../stores/uiStore';
import { DepartmentsTab } from './DepartmentsTab';
import { GeneralTab } from './GeneralTab';
import { HolidaysTab } from './HolidaysTab';
import { PicsTab } from './PicsTab';
import { UsersTab } from './UsersTab';

const tabs = [
  { key: 'users', labelKey: 'tab.users', Component: UsersTab },
  { key: 'departments', labelKey: 'tab.departments', Component: DepartmentsTab },
  { key: 'pics', labelKey: 'tab.pics', Component: PicsTab },
  { key: 'holidays', labelKey: 'tab.holidays', Component: HolidaysTab },
  { key: 'general', labelKey: 'tab.general', Component: GeneralTab },
] as const;

export function SettingsPage() {
  // The open tab is remembered so a reload stays on it.
  const active = useUiStore((s) => s.settingsTab);
  const setActive = useUiStore((s) => s.setSettingsTab);
  const { Component } = (tabs.find((tab) => tab.key === active) ?? tabs[0]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('settingsTitle')}</h1>
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActive(tab.key)}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm ${
              active === tab.key
                ? 'border-indigo-600 font-medium text-indigo-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>
      <div key={active} className="animate-fade-up">
        <Component />
      </div>
    </div>
  );
}
