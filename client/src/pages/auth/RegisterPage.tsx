import { t } from '../../lib/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { register } from '../../api/auth';
import { getErrorMessage } from '../../api/client';
import { getPublicSettings } from '../../api/settings';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuthStore } from '../../stores/authStore';
import { AuthCard, FormError } from './AuthCard';

export function RegisterPage() {
  const token = useAuthStore((s) => s.token);
  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', displayName: '', password: '', confirm: '' });
  const [localError, setLocalError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: register,
    onSuccess: ({ token, user }) => {
      setSession(token, user);
      navigate('/', { replace: true });
    },
  });

  const { data: publicSettings } = useQuery({ queryKey: ['publicSettings'], queryFn: getPublicSettings, retry: false });

  if (token) return <Navigate to="/" replace />;
  if (publicSettings?.allowRegistration === false) {
    return (
      <AuthCard title={t('register')}>
        <p className="text-sm text-slate-600">{t('registrationClosedNote')}</p>
        <Link to="/login" className="mt-4 block text-center text-sm font-medium text-blue-600 hover:underline">{t('login')}</Link>
      </AuthCard>
    );
  }

  function update(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirm) {
      setLocalError(t('passwordsMismatch'));
      return;
    }
    setLocalError(null);
    mutation.mutate({
      username: form.username,
      displayName: form.displayName || undefined,
      password: form.password,
    });
  }

  const error = localError ?? (mutation.isError ? getErrorMessage(mutation.error) : null);

  return (
    <AuthCard title={t('register')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label={t('username')}
          name="username"
          autoComplete="username"
          autoFocus
          required
          minLength={3}
          value={form.username}
          onChange={(e) => update('username', e.target.value)}
        />
        <TextField
          label={t('displayNameOptional')}
          name="displayName"
          value={form.displayName}
          onChange={(e) => update('displayName', e.target.value)}
        />
        <TextField
          label={t('password')}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          value={form.password}
          onChange={(e) => update('password', e.target.value)}
        />
        <TextField
          label={t('confirmPassword')}
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          value={form.confirm}
          onChange={(e) => update('confirm', e.target.value)}
        />
        <FormError message={error} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? t('registering') : t('register')}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-slate-500">
        {t('haveAccount')}{' '}
        <Link to="/login" className="font-medium text-blue-600 hover:underline">
          {t('login')}
        </Link>
      </p>
    </AuthCard>
  );
}
