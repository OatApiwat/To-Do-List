import type { ReactNode } from 'react';

/** Friendly empty state: a soft illustration, a message and an optional action. */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="animate-fade-up flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <svg viewBox="0 0 120 90" className="h-24 w-32" aria-hidden="true">
        <ellipse cx="60" cy="80" rx="44" ry="6" fill="#E2E8F0" />
        <rect x="22" y="18" width="76" height="54" rx="8" fill="#EEF2FF" stroke="#C7D2FE" strokeWidth="2" />
        <rect x="32" y="30" width="34" height="6" rx="3" fill="#A5B4FC" />
        <rect x="32" y="42" width="52" height="6" rx="3" fill="#C7D2FE" />
        <rect x="32" y="54" width="24" height="6" rx="3" fill="#6EE7B7" />
        <circle cx="92" cy="20" r="10" fill="#FDE68A" className="float-soft" />
      </svg>
      <p className="mt-3 font-medium text-slate-700">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-slate-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
