import type { Role } from '../stores/authStore';
import { api } from './client';
import type { Department, Holiday, HolidayRepeat, ManagedUser, Pic } from './types';

export const listUsers = () => api.get<ManagedUser[]>('/users').then((r) => r.data);
export const createUser = (input: { username: string; displayName?: string; password: string; role: Role }) =>
  api.post<ManagedUser>('/users', input).then((r) => r.data);
export const updateUser = (
  id: number,
  input: Partial<{ displayName: string | null; role: Role; isActive: boolean; password: string }>,
) => api.patch<ManagedUser>(`/users/${id}`, input).then((r) => r.data);
export const deleteUser = (id: number) => api.delete(`/users/${id}`);

export const listDepartments = () => api.get<Department[]>('/departments').then((r) => r.data);
export const createDepartment = (input: { name: string; code?: string | null }) =>
  api.post<Department>('/departments', input).then((r) => r.data);
export const updateDepartment = (id: number, input: Partial<Omit<Department, 'id'>>) =>
  api.patch<Department>(`/departments/${id}`, input).then((r) => r.data);
export const deleteDepartment = (id: number) => api.delete(`/departments/${id}`);

export type PicInput = {
  name: string;
  email: string | null;
  userId: number | null;
  departmentIds: number[];
  isActive?: boolean;
};
export const listPics = () => api.get<Pic[]>('/pics').then((r) => r.data);
export const createPic = (input: PicInput) => api.post<Pic>('/pics', input).then((r) => r.data);
export const updatePic = (id: number, input: Partial<PicInput>) =>
  api.patch<Pic>(`/pics/${id}`, input).then((r) => r.data);
export const deletePic = (id: number) => api.delete(`/pics/${id}`);

export const listHolidays = () => api.get<Holiday[]>('/holidays').then((r) => r.data);
export const createHoliday = (input: { date: string; name?: string | null; repeat: HolidayRepeat; repeatUntil: string | null }) =>
  api.post<Holiday>('/holidays', input).then((r) => r.data);
export const deleteHoliday = (id: number) => api.delete(`/holidays/${id}`);

export type AppSettings = { allowRegistration: boolean };
export const getAppSettings = () => api.get<AppSettings>('/settings').then((r) => r.data);
export const updateAppSettings = (input: Partial<AppSettings>) => api.patch<AppSettings>('/settings', input).then((r) => r.data);
/** Readable without signing in: the sign-in page uses it to offer "Create account". */
export const getPublicSettings = () => api.get<Pick<AppSettings, 'allowRegistration'>>('/settings/public').then((r) => r.data);
