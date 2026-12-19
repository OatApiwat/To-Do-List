import { t } from '../../lib/i18n';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { changePassword, logoutAll } from '../../api/auth';
import { alertError, confirmAction, toastSuccess } from '../../lib/notify';
import { getErrorMessage } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuthStore } from '../../stores/authStore';
import { AuthCard, FormError } from './AuthCard';

export function ChangePasswordPage() {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [localError, setLocalError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const mutation = useMutation({
    mutationFn: changePassword,
    onSuccess: ({ token: newToken, user: updated }) => {
      // The server issues a new token because the password change invalidates old ones.
      queryClient.setQueryData(['me', newToken], updated);
      setSession(newToken, updated);
      setDone(true);
    },
  });

  if (!user) return <Navigate to="/login" replace />;

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) {
      setLocalError(t('passwordsNewMismatch'));
      return;
    }
    setLocalError(null);
    mutation.mutate({ currentPassword: form.currentPassword, newPassword: form.newPassword });
  }

  if (done) {
    return (
      <AuthCard title={t('passwordChanged')}>
        <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
          {t('goToDashboard')}
        </Button>
      </AuthCard>
    );
  }

  const error = localError ?? (mutation.isError ? getErrorMessage(mutation.error) : null);

  return (
    <AuthCard title={t('changePassword')}>
      {user.mustChangePassword && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {t('defaultPasswordWarning')}
        </p>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label={t('currentPassword')}
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          value={form.currentPassword}
          onChange={(e) => update('currentPassword', e.target.value)}
        />
        <TextField
          label={t('newPassword')}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          value={form.newPassword}
          onChange={(e) => update('newPassword', e.target.value)}
        />
        <TextField
          label={t('confirmNewPassword')}
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={form.confirm}
          onChange={(e) => update('confirm', e.target.value)}
        />
        <FormError message={error} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? t('saving') : t('saveNewPassword')}
        </Button>
        {user.mustChangePassword ? (
          <Button type="button" variant="secondary" className="w-full" onClick={logout}>
            {t('logout')}
          </Button>
        ) : (
          <Button type="button" variant="secondary" className="w-full" onClick={() => navigate(-1)}>
            {t('cancel')}
          </Button>
        )}
      </form>
      {!user.mustChangePassword && (
        <div className="mt-6 border-t border-slate-100 pt-4 text-sm">
          <p className="mb-2 text-slate-500">{t('logoutAll.hint')}</p>
          <Button type="button" variant="secondary" className="w-full text-rose-700" onClick={signOutEverywhere}>
            {t('logoutAll.button')}
          </Button>
        </div>
      )}
    </AuthCard>
  );

  async function signOutEverywhere() {
    if (!(await confirmAction({ text: t('logoutAll.confirm'), confirmText: t('logoutAll.button'), danger: true }))) return;
    try {
      const session = await logoutAll();
      queryClient.setQueryData(['me', session.token], session.user);
      setSession(session.token, session.user);
      toastSuccess(t('logoutAll.done'));
    } catch (e) {
      alertError(e);
    }
  }
}
