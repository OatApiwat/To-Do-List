import { t } from '../../lib/i18n';
import type { ProjectSummary } from '../../api/projects';

export type Health = ProjectSummary['health'];

export const healthStyle: Record<Health, { strip: string; badge: string; dot: string; hex: string }> = {
  GREEN: { strip: 'border-l-emerald-500', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500', hex: '#10B981' },
  AMBER: { strip: 'border-l-amber-400', badge: 'bg-amber-50 text-amber-700 ring-amber-200', dot: 'bg-amber-400', hex: '#F59E0B' },
  RED: { strip: 'border-l-rose-500', badge: 'bg-rose-50 text-rose-700 ring-rose-200', dot: 'bg-rose-500', hex: '#F43F5E' },
  NONE: { strip: 'border-l-slate-300', badge: 'bg-slate-50 text-slate-500 ring-slate-200', dot: 'bg-slate-300', hex: '#CBD5E1' },
};

/** "On track / At risk / Off track" pill. */
export function HealthBadge({ health, title }: { health: Health; title?: string }) {
  const style = healthStyle[health];
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${style.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot} ${health === 'RED' ? 'animate-pulse' : ''}`} />
      {t(`exec.rag.${health}` as const)}
    </span>
  );
}

/** Circular progress (draws in on mount). */
export function ProgressRing({ value, size = 44, color = '#6366F1' }: { value: number; size?: number; color?: string }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const offset = length * (1 - Math.min(100, Math.max(0, value)) / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E2E8F0" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={value >= 100 ? '#10B981' : color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={length} strokeDashoffset={offset} className="ring-draw"
          style={{ ['--ring-length' as string]: length, transition: 'stroke-dashoffset 0.6s ease-out' }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums text-slate-700">{value}%</span>
    </div>
  );
}

/** Text for the health tooltip: planned vs actual. */
export const healthTitle = (p: Pick<ProjectSummary, 'plannedProgress' | 'actualProgress'>) =>
  `${t('exec.planPct')} ${p.plannedProgress}% · ${t('exec.actualPct')} ${p.actualProgress}%`;
