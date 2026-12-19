import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { t } from '../lib/i18n';

export type Role = 'ADMIN' | 'PM' | 'USER' | 'EXECUTIVE';

export type User = {
  id: number;
  username: string;
  displayName: string | null;
  role: Role;
  mustChangePassword: boolean;
};

type AuthState = {
  token: string | null;
  user: User | null;
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setSession: (token, user) => set({ token, user }),
      setUser: (user) => set({ user }),
      logout: () => set({ token: null, user: null }),
    }),
    { name: 'auth' },
  ),
);

export const roles: Role[] = ['ADMIN', 'PM', 'USER', 'EXECUTIVE'];
export const roleLabel = (role: Role) => t(`role.${role}` as const);
