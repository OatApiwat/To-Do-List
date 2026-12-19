import { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useAuthStore } from '../stores/authStore';

// A 4xx answer (no access, not found, bad input) will not change on retry: show it at once.
const retry = (failures: number, error: unknown) => {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status && status >= 400 && status < 500) return false;
  return failures < 3;
};

export const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry } } });

// Cached data belongs to the signed-in user: drop it on logout or when someone else signs in.
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id) queryClient.clear();
});
