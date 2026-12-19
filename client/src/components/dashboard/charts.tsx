import { dayDate } from '../../lib/dates';
import { locale, t } from '../../lib/i18n';
import type { SCurve } from '../../lib/projectHealth';
import { healthStyle, type Health } from '../ui/Health';

/** Donut of project health counts with the total in the middle. */
export function HealthDonut({ counts }: { counts: Record<Health, number> }) {
  const total = counts.GREEN + counts.AMBER + counts.RED;
  const size = 132;
  const r = 52;
  const length = 2 * Math.PI * r;
  let offset = 0;
  const order: Health[] = ['GREEN', 'AMBER', 'RED'];
  return (
    <div className="flex items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E2E8F0" strokeWidth={16} />
          {total > 0 &&
            order.map((h) => {
              const part = (counts[h] / total) * length;
              const el = (
                <circle
                  key={h} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={healthStyle[h].hex} strokeWidth={16}
                  strokeDasharray={`${part} ${length - part}`} strokeDashoffset={-offset} className="animate-fade-in"
                />
              );
              offset += part;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-slate-800">{total}</span>
          <span className="text-[11px] text-slate-500">{t('dash.projects')}</span>
        </div>
      </div>
      <ul className="space-y-2 text-sm">
        {order.map((h) => (
          <li key={h} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${healthStyle[h].dot}`} />
            <span className="w-24 text-slate-600">{t(`exec.rag.${h}` as const)}</span>
            <span className="font-semibold tabular-nums text-slate-800">{counts[h]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small S-curve: plan, baseline (if any) and actual to date, with a today marker. */
export function MiniSCurve({ curve }: { curve: SCurve }) {
  const W = 520;
  const H = 170;
  const pad = { l: 30, r: 8, t: 8, b: 22 };
  const n = curve.days.length;
  const x = (i: number) => pad.l + (n === 1 ? 0 : (i / (n - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / 100) * (H - pad.t - pad.b);
  const line = (values: (number | null)[]) =>
    values.map((v, i) => (v === null ? '' : `${i === 0 || values[i - 1] === null ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`)).join(' ');
  const fmt = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const ticks = [0, Math.floor((n - 1) / 2), n - 1];
  const actualArea = `${line(curve.actual)} L${x(curve.todayIndex).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto max-h-72 w-full" role="img" aria-label={t('exec.sCurve')}>
        <defs>
          <linearGradient id="actual-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#6366F1" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#E2E8F0" strokeWidth={1} />
            <text x={pad.l - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="#94A3B8">{v}</text>
          </g>
        ))}
        {ticks.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="9" fill="#94A3B8">
            {fmt.format(dayDate(curve.days[i]))}
          </text>
        ))}
        {curve.todayIndex >= 0 && <path d={actualArea} fill="url(#actual-fill)" className="animate-fade-in" />}
        {curve.baseline && <path d={line(curve.baseline)} fill="none" stroke="#C4B5FD" strokeWidth={2} strokeDasharray="4 3" />}
        <path d={line(curve.plan)} fill="none" stroke="#38BDF8" strokeWidth={2.5} pathLength={1} className="line-draw" />
        {curve.todayIndex >= 0 && (
          <>
            <path d={line(curve.actual)} fill="none" stroke="#4F46E5" strokeWidth={2.5} pathLength={1} className="line-draw" />
            <line x1={x(curve.todayIndex)} x2={x(curve.todayIndex)} y1={pad.t} y2={y(0)} stroke="#F59E0B" strokeWidth={1.5} strokeDasharray="3 3" />
            <circle cx={x(curve.todayIndex)} cy={y(curve.actual[curve.todayIndex] ?? 0)} r={4} fill="#4F46E5" stroke="white" strokeWidth={2} />
          </>
        )}
      </svg>
      <div className="mt-1 flex flex-wrap gap-4 text-xs text-slate-500">
        <Legend color="bg-sky-400" label={t('exec.sPlan')} />
        {curve.baseline && <Legend color="bg-violet-300" label={t('exec.sBaseline')} />}
        <Legend color="bg-indigo-600" label={t('exec.sActual')} />
        <Legend color="bg-amber-400" label={t('today')} />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-1.5 w-4 rounded-full ${color}`} />
      {label}
    </span>
  );
}
