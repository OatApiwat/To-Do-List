import { confirmAction } from '../../lib/notify';
import { t } from '../../lib/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createUser, deleteUser, listUsers, updateUser } from '../../api/settings';
import type { ManagedUser } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SelectField } from '../../components/ui/SelectField';
import { Badge, LinkButton, Table } from '../../components/ui/Table';
import { TextField } from '../../components/ui/TextField';
import { useSaveMutation } from '../../lib/useCrud';
import { roleLabel, roles, useAuthStore, type Role } from '../../stores/authStore';

type Form = { username: string; displayName: string; password: string; role: Role; isActive: boolean };
const emptyForm: Form = { username: '', displayName: '', password: '', role: 'USER', isActive: true };

export function UsersTab() {
  const me = useAuthStore((s) => s.user);
  const { data: users = [], isLoading } = useQuery({ queryKey: ['users'], queryFn: listUsers });
  const [editing, setEditing] = useState<ManagedUser | 'new' | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);

  const close = () => setEditing(null);
  const save = useSaveMutation(
    async (f: Form) => {
      if (editing === 'new') {
        return createUser({ username: f.username, displayName: f.displayName || undefined, password: f.password, role: f.role });
      }
      return updateUser((editing as ManagedUser).id, {
        displayName: f.displayName || null,
        role: f.role,
        isActive: f.isActive,
        ...(f.password && { password: f.password }),
      });
    },
    // ['me'] refreshes the sidebar name when admins edit themselves.
    [['users'], ['pics'], ['me']],
    close,
  );
  const remove = useSaveMutation((id: number) => deleteUser(id), [['users'], ['pics']], undefined, 'toast.deleted');

  function openEdit(user: ManagedUser | 'new') {
    setForm(
      user === 'new'
        ? emptyForm
        : { username: user.username, displayName: user.displayName ?? '', password: '', role: user.role, isActive: user.isActive },
    );
    setEditing(user);
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={() => openEdit('new')}>{t('addUser')}</Button>
      </div>
      <Table
        head={
          <tr>
            <th className="px-4 py-2">{t('username')}</th>
            <th className="px-4 py-2">{t('displayName')}</th>
            <th className="px-4 py-2">{t('role')}</th>
            <th className="px-4 py-2">{t('linkedPic')}</th>
            <th className="px-4 py-2">{t('status')}</th>
            <th className="px-4 py-2 text-right">{t('manage')}</th>
          </tr>
        }
      >
        {isLoading && (
          <tr>
            <td colSpan={6} className="px-4 py-6 text-center text-slate-400">{t('loading')}</td>
          </tr>
        )}
        {users.map((u) => (
          <tr key={u.id}>
            <td className="px-4 py-2 font-medium">{u.username}</td>
            <td className="px-4 py-2">{u.displayName ?? '-'}</td>
            <td className="px-4 py-2">
              <Badge tone={u.role === 'ADMIN' ? 'red' : u.role === 'PM' ? 'blue' : u.role === 'EXECUTIVE' ? 'amber' : 'slate'}>{roleLabel(u.role)}</Badge>
            </td>
            <td className="px-4 py-2">{u.pic?.name ?? <span className="text-slate-400">-</span>}</td>
            <td className="px-4 py-2">
              {u.isActive ? <Badge tone="green">{t('active')}</Badge> : <Badge>{t('inactive')}</Badge>}
              {u.mustChangePassword && <span className="ml-2 text-xs text-amber-700">{t('awaitingPasswordChange')}</span>}
            </td>
            <td className="space-x-3 px-4 py-2 text-right">
              <LinkButton onClick={() => openEdit(u)}>{t('edit')}</LinkButton>
              {u.id !== me?.id && (
                <LinkButton danger onClick={async () => (await confirmAction({ text: t('confirmDeleteUser', { name: u.username }), confirmText: t('delete'), danger: true })) && remove.mutate(u.id)}>
                  {t('delete')}
                </LinkButton>
              )}
            </td>
          </tr>
        ))}
      </Table>

      <Modal
        open={editing !== null}
        title={editing === 'new' ? t('newUser') : t('editUser')}
        onClose={close}
        footer={
          <>
            <Button variant="secondary" onClick={close}>{t('cancel')}</Button>
            <Button onClick={() => save.mutate(form)} disabled={save.isPending}>{t('save')}</Button>
          </>
        }
      >
        <TextField
          label={t('username')}
          name="username"
          value={form.username}
          disabled={editing !== 'new'}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
        />
        <TextField label={t('displayName')} name="displayName" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        {editing !== 'new' && editing?.id === me?.id ? (
          // Resetting your own password here would sign you out; the Change password page keeps you signed in.
          <p className="text-xs text-slate-500">{t('ownPasswordHint')}</p>
        ) : (
        <TextField
          label={editing === 'new' ? t('initialPassword') : t('resetPasswordOptional')}
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        )}
        <SelectField label={t('role')} name="role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
          {roles.map((r) => (
            <option key={r} value={r}>{roleLabel(r)}</option>
          ))}
        </SelectField>
        {editing !== 'new' && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            {t('accountEnabled')}
          </label>
        )}
        <p className="text-xs text-slate-500">{t('forcePasswordHint')}</p>
      </Modal>
    </div>
  );
}
