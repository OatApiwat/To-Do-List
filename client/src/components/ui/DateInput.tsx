import { useRef } from 'react';
import { formatDate } from '../../lib/format';
import { t } from '../../lib/i18n';
import { Icon } from './Icon';

type Props = {
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  /** Smaller control for toolbars. */
  compact?: boolean;
  className?: string;
};

/**
 * Date picker that shows the date in the app's own format (DD/MM/YYYY)
 * instead of the browser's mm/dd/yyyy. The native picker sits invisibly on top, so clicking
 * anywhere opens the browser calendar and the value stays a YYYY-MM-DD string.
 */
export function DateInput({ value, onChange, min, max, disabled, required, id, name, compact, className = '' }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const open = () => {
    try {
      ref.current?.showPicker?.();
    } catch {
      // older browsers: focusing the input is enough
    }
  };
  return (
    <div className={`relative ${compact ? 'inline-flex' : 'flex w-full'} ${className}`}>
      <input
        ref={ref}
        id={id}
        name={name}
        type="date"
        value={value}
        min={min}
        max={max}
        required={required}
        disabled={disabled}
        onClick={open}
        onChange={(e) => onChange(e.target.value)}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <div
        className={`pointer-events-none flex w-full items-center gap-2 rounded-md border border-slate-300 bg-white peer-focus:border-indigo-500 peer-focus:ring-2 peer-focus:ring-indigo-100 peer-disabled:bg-slate-100 peer-disabled:text-slate-400 ${
          compact ? 'min-w-32 px-2 py-1' : 'px-3 py-2'
        }`}
      >
        <Icon name="calendar" className="h-4 w-4 shrink-0 text-slate-400" />
        <span className={`flex-1 whitespace-nowrap ${value ? 'text-slate-800' : 'text-slate-400'}`}>{value ? formatDate(value) : t('pickDate')}</span>
      </div>
      {value && !required && !disabled && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label={t('clearDate')}
          className="absolute right-1.5 top-1/2 z-10 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/** Labelled date field for forms (same look as TextField). */
export function DateField({ label, ...props }: Props & { label: string }) {
  return (
    <label htmlFor={props.id ?? props.name} className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{label}</span>
      <DateInput {...props} id={props.id ?? props.name} />
    </label>
  );
}
