import { getLang, t } from '../lib/i18n';
import axios, { isAxiosError } from 'axios';
import { useAuthStore } from '../stores/authStore';

export const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers['Accept-Language'] = getLang();
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (isAxiosError(error) && error.response?.status === 401) {
      useAuthStore.getState().logout();
    }
    // An admin reset this user's password: send them to the change-password page.
    if (isAxiosError(error) && (error.response?.data as { code?: string } | undefined)?.code === 'passwordChangeRequired') {
      const { user, setUser } = useAuthStore.getState();
      if (user && !user.mustChangePassword) setUser({ ...user, mustChangePassword: true });
    }
    return Promise.reject(error);
  },
);

export function getErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const message = (error.response?.data as { error?: string } | undefined)?.error;
    if (message) return message;
    // The Vite proxy answers with an empty 5xx when the API server is not running.
    if (!error.response || error.response.status >= 500) {
      return t('apiUnreachable');
    }
  }
  return t('genericError');
}

