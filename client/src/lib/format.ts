import { locale } from './i18n';

// Dates are always shown day/month/year (e.g. 17/10/2026), the same in Thai, English and exports.
const pad = (n: number) => String(n).padStart(2, '0');

/** Formats a YYYY-MM-DD string as DD/MM/YYYY. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '-';
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
}

/** Formats a timestamp in the viewer's local time as DD/MM/YYYY HH:MM. */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "+5d" / "-3d" / "0d" for plan slip against the baseline. */
export function formatSlip(days: number | null): string {
  if (days === null) return '-';
  return `${days > 0 ? '+' : ''}${days}${locale().startsWith('th') ? ' วัน' : 'd'}`;
}
