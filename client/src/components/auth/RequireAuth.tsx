import { t } from '../../lib/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getMe } from '../../api/auth';
import { roleLabel, useAuthStore, type Role } from '../../stores/authStore';

/** Redirects to login when signed out and to the password page when a change is required. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const location = useLocation();

  // Refresh the stored profile so role changes made by an admin take effect.
  const { data } = useQuery({ queryKey: ['me', token], queryFn: getMe, enabled: !!token });
  useEffect(() => {
    if (data) setUser(data);
  }, [data, setUser]);

  if (!token || !user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (!user || !roles.includes(user.role)) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">{t('noAccess')}</h1>
        <p className="mt-2 text-sm text-slate-500">{t('noAccessHint', { roles: roles.map(roleLabel).join(', ') })}</p>
      </div>
    );
  }
  return <>{children}</>;
}
