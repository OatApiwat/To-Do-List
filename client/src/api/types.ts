import type { Role } from '../stores/authStore';

export type Department = { id: number; name: string; code: string | null; isActive: boolean; picCount?: number };

export type Pic = {
  id: number;
  name: string;
  email: string | null;
  isActive: boolean;
  user: { id: number; username: string } | null;
  departments: { id: number; name: string }[];
};

export type ManagedUser = {
  id: number;
  username: string;
  displayName: string | null;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  pic: { id: number; name: string } | null;
};

export type HolidayRepeat = 'NONE' | 'WEEKLY' | 'YEARLY';
export type Holiday = { id: number; date: string; name: string | null; repeat: HolidayRepeat; repeatUntil: string | null };
