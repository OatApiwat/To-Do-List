import type { ReactNode } from 'react';
import { LanguageSwitch } from '../../components/ui/LanguageSwitch';

export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[calc(100vh/var(--zoom))] items-center justify-center px-4">
      <div className="w-full max-w-sm animate-scale-in rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-1 flex items-center justify-between text-sm font-medium text-blue-700">
          Project Gantt
          <LanguageSwitch />
        </div>
        <h1 className="mb-6 text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p>;
}
