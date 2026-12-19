import { confirmAction } from '../../lib/notify';
import { t } from '../../lib/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createPic, deletePic, listDepartments, listPics, listUsers, updatePic, type PicInput } from '../../api/settings';
import type { Pic } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { CheckboxList } from '../../components/ui/CheckboxList';
import { Modal } from '../../components/ui/Modal';
import { SelectField } from '../../components/ui/SelectField';
import { Badge, LinkButton, Table } from '../../components/ui/Table';
import { TextField } from '../../components/ui/TextField';
import { useSaveMutation } from '../../lib/useCrud';

const emptyForm: Required<PicInput> = { name: '', email: '', userId: null, departmentIds: [], isActive: true };

export function PicsTab() {
  const { data: pics = [] } = useQuery({ queryKey: ['pics'], queryFn: listPics });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: listDepartments });
  const { data: users = [] } = useQuery({ queryKey: ['users'], queryFn: listUsers });
  const [editing, setEditing] = useState<Pic | 'new' | null>(null);
  const [form, setForm] = useState(emptyForm);

  const close = () => setEditing(null);
  const save = useSaveMutation(
    (f: Required<PicInput>) => {
      const input = { ...f, email: f.email || null };
      return editing === 'new' ? createPic(input) : updatePic((editing as Pic).id, input);
    },
    [['pics'], ['users'], ['departments']],
    close,
  );
  const remove = useSaveMutation((id: number) => deletePic(id), [['pics'], ['users'], ['departments']], undefined, 'toast.deleted');

  function openEdit(p: Pic | 'new') {
    setForm(
      p === 'new'
        ? emptyForm
        : { name: p.name, email: p.email ?? '', userId: p.user?.id ?? null, departmentIds: p.departments.map((d) => d.id), isActive: p.isActive },
    );
    setEditing(p);
  }

  // A user account can be linked to only one PIC.
  const editingId = editing && editing !== 'new' ? editing.id : null;
  const availableUsers = users.filter((u) => !u.pic || u.pic.id === editingId);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">{t('picsHint')}</p>
        <Button onClick={() => openEdit('new')}>{t('addPic')}</Button>
      </div>
      <Table
        head={
          <tr>
            <th className="px-4 py-2">{t('name')}</th>
            <th className="px-4 py-2">{t('department')}</th>
            <th className="px-4 py-2">{t('email')}</th>
            <th className="px-4 py-2">{t('userAccount')}</th>
            <th className="px-4 py-2">{t('status')}</th>
            <th className="px-4 py-2 text-right">{t('manage')}</th>
          </tr>
        }
      >
        {pics.length === 0 && (
          <tr>
            <td colSpan={6} className="px-4 py-6 text-center text-slate-400">{t('noPics')}</td>
          </tr>
        )}
        {pics.map((p) => (
          <tr key={p.id}>
            <td className="px-4 py-2 font-medium">{p.name}</td>
            <td className="px-4 py-2">
              <div className="flex flex-wrap gap-1">
                {p.departments.length ? p.departments.map((d) => <Badge key={d.id} tone="blue">{d.name}</Badge>) : '-'}
              </div>
            </td>
            <td className="px-4 py-2">{p.email ?? '-'}</td>
            <td className="px-4 py-2">{p.user?.username ?? <span className="text-slate-400">-</span>}</td>
            <td className="px-4 py-2">{p.isActive ? <Badge tone="green">{t('active')}</Badge> : <Badge>{t('inactive')}</Badge>}</td>
            <td className="space-x-3 px-4 py-2 text-right">
              <LinkButton onClick={() => openEdit(p)}>{t('edit')}</LinkButton>
              <LinkButton danger onClick={async () => (await confirmAction({ text: t('confirmDeletePic', { name: p.name }), confirmText: t('delete'), danger: true })) && remove.mutate(p.id)}>{t('delete')}</LinkButton>
            </td>
          </tr>
        ))}
      </Table>

      <Modal
        open={editing !== null}
        title={editing === 'new' ? t('newPic') : t('editPic')}
        onClose={close}
        footer={
          <>
            <Button variant="secondary" onClick={close}>{t('cancel')}</Button>
            <Button onClick={() => save.mutate(form)} disabled={save.isPending}>{t('save')}</Button>
          </>
        }
      >
        <TextField label={t('name')} name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <TextField label={t('emailOptional')} name="email" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <SelectField
          label={t('linkUser')}
          name="userId"
          value={form.userId ?? ''}
          onChange={(e) => setForm({ ...form, userId: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">{t('notLinked')}</option>
          {availableUsers.map((u) => (
            <option key={u.id} value={u.id}>
              {u.username}
              {u.displayName ? ` (${u.displayName})` : ''}
            </option>
          ))}
        </SelectField>
        <CheckboxList
          label={t('departmentsMulti')}
          options={departments.filter((d) => d.isActive || form.departmentIds.includes(d.id)).map((d) => ({ value: d.id, label: d.name }))}
          value={form.departmentIds}
          onChange={(departmentIds) => setForm({ ...form, departmentIds })}
          emptyText={t('noDepartmentsHint')}
        />
        {editing !== 'new' && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            {t('enabled')}
          </label>
        )}
      </Modal>
    </div>
  );
}
