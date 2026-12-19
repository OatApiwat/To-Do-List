import { Link } from 'react-router-dom';
import { t } from '../lib/i18n';

/** Any address the app does not know, and errors thrown while showing a page. */
export function NotFoundPage({ crashed = false }: { crashed?: boolean }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-5xl font-bold text-slate-300">{crashed ? '!' : '404'}</p>
      <h1 className="mt-3 text-xl font-semibold text-slate-800">{t(crashed ? 'crash.title' : 'notFound.title')}</h1>
      <p className="mt-2 text-sm text-slate-500">{t(crashed ? 'crash.hint' : 'notFound.hint')}</p>
      <Link to="/" className="mt-6 inline-block rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
        {t('goToDashboard')}
      </Link>
    </div>
  );
}
