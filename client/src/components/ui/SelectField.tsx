import type { SelectHTMLAttributes } from 'react';

type Props = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

export function SelectField({ label, id, children, ...props }: Props) {
  const selectId = id ?? props.name;
  return (
    <label htmlFor={selectId} className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <select
        id={selectId}
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        {...props}
      >
        {children}
      </select>
    </label>
  );
}
