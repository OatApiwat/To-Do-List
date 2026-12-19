import { confirmAction } from '../../lib/notify';
import { t } from '../../lib/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createDepartment, deleteDepartment, listDepartments, updateDepartment } from '../../api/settings';
import type { Department } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { Badge, LinkButton, Table } from '../../components/ui/Table';
import { TextField } from '../../components/ui/TextField';
import { useSaveMutation } from '../../lib/useCrud';

type Form = { name: string; code: string; isActive: boolean };

export function DepartmentsTab() {
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: listDepartments });
  const [editing, setEditing] = useState<Department | 'new' | null>(null);
  const [form, setForm] = useState<Form>({ name: '', code: '', isActive: true });

  const close = () => setEditing(null);
  const save = useSaveMutation(
    (f: Form) =>
      editing === 'new'
        ? createDepartment({ name: f.name, code: f.code || null })
        : updateDepartment((editing as Department).id, { name: f.name, code: f.code || null, isActive: f.isActive }),
    [['departments'], ['pics']],
    close,
  );
  const remove = useSaveMutation((id: number) => deleteDepartment(id), [['departments']], undefined, 'toast.deleted');

  function openEdit(d: Department | 'new') {
    setForm(d === 'new' ? { name: '', code: '', isActive: true } : { name: d.name, code: d.code ?? '', isActive: d.isActive });
    setEditing(d);
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button onClick={() => openEdit('new')}>{t('addDepartment')}</Button>
      </div>
      <Table
        head={
          <tr>
            <th className="px-4 py-2">{t('code')}</th>
            <th className="px-4 py-2">{t('departmentName')}</th>
            <th className="px-4 py-2">{t('picCount')}</th>
            <th className="px-4 py-2">{t('status')}</th>
            <th className="px-4 py-2 text-right">{t('manage')}</th>
          </tr>
        }
      >
        {departments.length === 0 && (
          <tr>
            <td colSpan={5} className="px-4 py-6 text-center text-slate-400">{t('noDepartments')}</td>
          </tr>
        )}
        {departments.map((d) => (
          <tr key={d.id}>
            <td className="px-4 py-2">{d.code ?? '-'}</td>
            <td className="px-4 py-2 font-medium">{d.name}</td>
            <td className="px-4 py-2">{d.picCount ?? 0}</td>
            <td className="px-4 py-2">{d.isActive ? <Badge tone="green">{t('active')}</Badge> : <Badge>{t('inactive')}</Badge>}</td>
            <td className="space-x-3 px-4 py-2 text-right">
              <LinkButton onClick={() => openEdit(d)}>{t('edit')}</LinkButton>
              <LinkButton danger onClick={async () => (await confirmAction({ text: t('confirmDeleteDepartment', { name: d.name }), confirmText: t('delete'), danger: true })) && remove.mutate(d.id)}>{t('delete')}</LinkButton>
            </td>
          </tr>
        ))}
      </Table>

      <Modal
        open={editing !== null}
        title={editing === 'new' ? t('newDepartment') : t('editDepartment')}
        onClose={close}
        footer={
          <>
            <Button variant="secondary" onClick={close}>{t('cancel')}</Button>
            <Button onClick={() => save.mutate(form)} disabled={save.isPending}>{t('save')}</Button>
          </>
        }
      >
        <TextField label={t('departmentName')} name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <TextField label={t('departmentCodeOptional')} name="code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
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
