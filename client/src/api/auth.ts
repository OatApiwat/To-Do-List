import type { User } from '../stores/authStore';
import { api } from './client';

type Session = { token: string; user: User };

export async function login(input: { username: string; password: string }): Promise<Session> {
  const { data } = await api.post<Session>('/auth/login', input);
  return data;
}

export async function register(input: {
  username: string;
  displayName?: string;
  password: string;
}): Promise<Session> {
  const { data } = await api.post<Session>('/auth/register', input);
  return data;
}

export async function getMe(): Promise<User> {
  const { data } = await api.get<{ user: User }>('/auth/me');
  return data.user;
}

/** Signs out every device (tokens issued so far stop working); returns a fresh token for this one. */
export async function logoutAll(): Promise<{ token: string; user: User }> {
  const { data } = await api.post<{ token: string; user: User }>('/auth/logout-all');
  return data;
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ token: string; user: User }> {
  const { data } = await api.post<{ token: string; user: User }>('/auth/change-password', input);
  return data;
}
