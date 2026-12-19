import SweetAlert from 'sweetalert2';
import { getErrorMessage } from '../api/client';
import { t } from './i18n';

// All user-facing alerts, confirmations and toasts go through SweetAlert2 so they look the same everywhere.
const colors = { primary: '#2563eb', danger: '#dc2626', cancel: '#64748b' };
// heightAuto off: otherwise SweetAlert2 sets height:auto on <html>/<body> and breaks the full-height layout.
const Swal = SweetAlert.mixin({ heightAuto: false });

/** Shows an error dialog; accepts an Error/axios error or a plain message. */
export function alertError(error: unknown) {
  if (isStaleBuildError(error)) return alertReload();
  return Swal.fire({
    icon: 'error',
    title: t('alert.errorTitle'),
    text: typeof error === 'string' ? error : getErrorMessage(error),
    confirmButtonText: t('alert.ok'),
    confirmButtonColor: colors.primary,
  });
}

/**
 * After a new version is deployed, a page opened before it asks for parts (such as the PowerPoint
 * export) that no longer exist. Nothing is wrong with the data: reloading the page fixes it.
 */
function isStaleBuildError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return /dynamically imported module|module script failed|error loading dynamically|Unable to preload CSS/i.test(message);
}

async function alertReload() {
  await Swal.fire({
    icon: 'info',
    title: t('alert.updatedTitle'),
    text: t('alert.updatedText'),
    confirmButtonText: t('alert.reload'),
    confirmButtonColor: colors.primary,
    allowOutsideClick: false,
  });
  window.location.reload();
}

/** Asks the user to confirm; resolves true only when they press the confirm button. */
export async function confirmAction(options: { text: string; confirmText: string; danger?: boolean }): Promise<boolean> {
  const result = await Swal.fire({
    icon: options.danger ? 'warning' : 'question',
    title: t('alert.confirmTitle'),
    text: options.text,
    footer: options.danger ? t('alert.irreversible') : undefined,
    showCancelButton: true,
    confirmButtonText: options.confirmText,
    cancelButtonText: t('cancel'),
    confirmButtonColor: options.danger ? colors.danger : colors.primary,
    cancelButtonColor: colors.cancel,
    reverseButtons: true,
    focusCancel: options.danger,
  });
  return result.isConfirmed;
}

/** Small auto-closing success message in the top-right corner. */
export function toastSuccess(text: string) {
  return Swal.fire({ toast: true, position: 'top-end', icon: 'success', title: text, showConfirmButton: false, timer: 2000, timerProgressBar: true });
}

/** Asks why the plan changed. Resolves the trimmed reason, or null when the user cancels. */
export async function promptPlanReason(summary: string): Promise<string | null> {
  const result = await Swal.fire({
    icon: 'info',
    title: t('reason.title'),
    html: `<div style="font-size:14px;color:#475569">${escapeHtml(summary)}</div>`,
    input: 'textarea',
    inputPlaceholder: t('reason.placeholder'),
    inputAttributes: { maxlength: '500' },
    showCancelButton: true,
    confirmButtonText: t('save'),
    cancelButtonText: t('cancel'),
    confirmButtonColor: colors.primary,
    cancelButtonColor: colors.cancel,
    reverseButtons: true,
    inputValidator: (value) => (value.trim() ? undefined : t('reason.required')),
  });
  return result.isConfirmed ? String(result.value).trim() : null;
}

/** Asks why a task is being cancelled (it will not be delivered). Resolves the reason, or null. */
export async function promptCancelReason(taskName: string, hasChildren: boolean): Promise<string | null> {
  const result = await Swal.fire({
    icon: 'warning',
    title: t('cancel.title'),
    html: `<div style="font-size:14px;color:#475569"><b>${escapeHtml(taskName)}</b><br>${escapeHtml(t(hasChildren ? 'cancel.explainChildren' : 'cancel.explain'))}</div>`,
    input: 'textarea',
    inputPlaceholder: t('cancel.placeholder'),
    inputAttributes: { maxlength: '500' },
    showCancelButton: true,
    confirmButtonText: t('cancel.confirm'),
    cancelButtonText: t('cancel.keep'),
    confirmButtonColor: colors.danger,
    cancelButtonColor: colors.cancel,
    reverseButtons: true,
    inputValidator: (value) => (value.trim() ? undefined : t('cancel.required')),
  });
  return result.isConfirmed ? String(result.value).trim() : null;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
