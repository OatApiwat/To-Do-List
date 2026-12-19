import { t, useLangStore, type Lang } from '../../lib/i18n';

const langs: { value: Lang; label: string }[] = [
  { value: 'th', label: 'TH' },
  { value: 'en', label: 'EN' },
];

export function LanguageSwitch({ dark = false, vertical = false }: { dark?: boolean; vertical?: boolean }) {
  const lang = useLangStore((s) => s.lang);
  const setLang = useLangStore((s) => s.setLang);
  return (
    <div className={`flex overflow-hidden rounded-md border text-xs ${vertical ? 'flex-col' : ''} ${dark ? 'border-white/15' : 'border-slate-300'}`} role="group" aria-label={t('language')}>
      {langs.map((l) => (
        <button
          key={l.value}
          onClick={() => setLang(l.value)}
          className={`px-2 py-0.5 font-medium ${
            dark
              ? lang === l.value ? 'bg-white/90 text-slate-900' : 'bg-transparent text-slate-300 hover:bg-white/10'
              : lang === l.value ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
