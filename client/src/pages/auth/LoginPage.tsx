import { t } from '../../lib/i18n';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { login } from '../../api/auth';
import { getErrorMessage } from '../../api/client';
import { getPublicSettings } from '../../api/settings';
import { Button } from '../../components/ui/Button';
import { TextField } from '../../components/ui/TextField';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { AuthCard, FormError } from './AuthCard';

export function LoginPage() {
  const token = useAuthStore((s) => s.token);
  const setSession = useAuthStore((s) => s.setSession);
  const navigate = useNavigate();
  const location = useLocation();
  const lastPath = useUiStore((s) => s.lastPath);
  const lastUserId = useUiStore((s) => s.lastUserId);
  const from = (location.state as { from?: string } | null)?.from ?? lastPath;
  const { data: publicSettings } = useQuery({ queryKey: ['publicSettings'], queryFn: getPublicSettings, retry: false });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const mutation = useMutation({
    mutationFn: login,
    onSuccess: ({ token, user }) => {
      setSession(token, user);
      // Return to the page this user had open; a different user starts on the dashboard.
      const target = lastUserId === null || lastUserId === user.id ? from : '/';
      navigate(user.mustChangePassword ? '/change-password' : target, { replace: true });
    },
  });

  if (token) return <Navigate to={from} replace />;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    mutation.mutate({ username, password });
  }

  return (
    <AuthCard title={t('login')}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label={t('username')}
          name="username"
          autoComplete="username"
          autoFocus
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <TextField
          label={t('password')}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError message={mutation.isError ? getErrorMessage(mutation.error) : null} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? t('loggingIn') : t('login')}
        </Button>
      </form>
      {publicSettings?.allowRegistration === false ? (
        <p className="mt-4 text-center text-sm text-slate-500">{t('registrationClosedNote')}</p>
      ) : (
        <p className="mt-4 text-center text-sm text-slate-500">
          {t('noAccount')}{' '}
          <Link to="/register" className="font-medium text-blue-600 hover:underline">
            {t('register')}
          </Link>
        </p>
      )}
    </AuthCard>
  );
}
