import { t } from '../../lib/i18n';

type Option = { value: number; label: string; hint?: string };

type Props = {
  label: string;
  options: Option[];
  value: number[];
  onChange: (value: number[]) => void;
  emptyText?: string;
};

/** Scrollable multi-select made of checkboxes; keeps long PIC lists usable without a library. */
export function CheckboxList({ label, options, value, onChange, emptyText = t('noData') }: Props) {
  function toggle(id: number) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }
  return (
    <div className="text-sm">
      <div className="mb-1 font-medium text-slate-700">{label}</div>
      <div className="max-h-48 overflow-y-auto rounded-md border border-slate-300 p-2">
        {options.length === 0 && <p className="px-1 text-slate-400">{emptyText}</p>}
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-slate-50">
            <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            <span>{o.label}</span>
            {o.hint && <span className="text-xs text-slate-400">{o.hint}</span>}
          </label>
        ))}
      </div>
    </div>
  );
}
