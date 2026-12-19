import { useEffect, useState } from 'react';
import { Icon } from '../ui/Icon';
import { t } from '../../lib/i18n';
import {
  ZOOM_STEP,
  clampUserZoom,
  currentZoom,
  getUserZoom,
  screenZoom,
  setUserZoom,
  USER_MAX_ZOOM,
  USER_MIN_ZOOM,
} from '../../lib/screenScale';

/**
 * Scales the whole page (the CSS `--zoom` the layout reads). The chosen level is remembered in
 * localStorage; "Auto" clears it and returns to the automatic screen fit. Sits in the dark sidebar
 * header, so it uses light-on-dark styling; `compact` stacks it for the collapsed icon rail.
 */
export function ZoomControl({ compact = false }: { compact?: boolean }) {
  const [level, setLevel] = useState<number | null>(() => getUserZoom());

  // Keep the shown percentage in sync when the window resizes back to the automatic mode.
  useEffect(() => {
    const onResize = () => setLevel(getUserZoom());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isAuto = level == null;
  // When following the screen, +/- start from the current automatic size.
  const shown = level ?? currentZoom();

  const set = (value: number | null) => {
    setUserZoom(value);
    setLevel(value == null ? null : clampUserZoom(value));
  };

  const zoomIn = () => set(clampUserZoom((level ?? screenZoom()) + ZOOM_STEP));
  const zoomOut = () => set(clampUserZoom((level ?? screenZoom()) - ZOOM_STEP));

  const btn =
    'flex h-6 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30';
  const pill =
    'rounded-md px-1 text-center text-[11px] font-medium leading-6 tabular-nums text-slate-200 hover:bg-white/10 hover:text-white';

  return (
    <div
      className={`flex items-center gap-0.5 rounded-lg border border-white/15 bg-white/5 p-0.5 ${compact ? 'flex-col' : ''}`}
      role="group"
      aria-label={t('zoom.level')}
    >
      <button type="button" className={btn} onClick={zoomIn} disabled={shown >= USER_MAX_ZOOM} title={t('zoom.in')} aria-label={t('zoom.in')}>
        <Icon name="zoom-in" className="h-4 w-4" />
      </button>
      <button
        type="button"
        className={`${pill} ${compact ? 'w-6' : 'min-w-11'}`}
        onClick={() => (isAuto ? zoomIn() : set(null))}
        title={isAuto ? `${t('zoom.auto')}: ${t('zoom.current', { n: Math.round(shown * 100) })}` : t('zoom.reset')}
      >
        {isAuto ? t('zoom.auto') : `${Math.round(shown * 100)}`}
      </button>
      <button type="button" className={btn} onClick={zoomOut} disabled={shown <= USER_MIN_ZOOM} title={t('zoom.out')} aria-label={t('zoom.out')}>
        <Icon name="zoom-out" className="h-4 w-4" />
      </button>
    </div>
  );
}
