import { t } from '../../lib/i18n';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  createProject,
  listProjectPeople,
  projectStatusLabel,
  projectStatuses,
  updateProject,
  userName,
  type ProjectDetail,
  type ProjectInput,
  type ProjectStatus,
} from '../../api/projects';
import { listPics } from '../../api/settings';
import { Button } from '../../components/ui/Button';
import { CheckboxList } from '../../components/ui/CheckboxList';
import { Modal } from '../../components/ui/Modal';
import { SelectField } from '../../components/ui/SelectField';
import { TextField } from '../../components/ui/TextField';
import { confirmAction } from '../../lib/notify';
import { useSaveMutation } from '../../lib/useCrud';
import { roleLabel, useAuthStore } from '../../stores/authStore';

type Props = { open: boolean; project?: ProjectDetail; onClose: () => void; onSaved?: (id: number) => void };

const emptyForm: ProjectInput = { name: '', description: '', status: 'ACTIVE', excludeWeekends: true, assigneeIds: [], managerIds: [] };

export function ProjectFormModal({ open, project, onClose, onSaved }: Props) {
  const { data: pics = [] } = useQuery({ queryKey: ['pics'], queryFn: listPics, enabled: open });
  const me = useAuthStore((s) => s.user)!;
  // Owner and co-managers are picked by the owner or an admin (anyone creating a project is its owner).
  const managesPeople = !project || project.isOwner;
  const { data: people = [] } = useQuery({ queryKey: ['projectPeople'], queryFn: listProjectPeople, enabled: open && managesPeople });
  const [form, setForm] = useState<ProjectInput>(emptyForm);

  useEffect(() => {
    if (!open) return;
    setForm(
      project
        ? {
            name: project.name,
            description: project.description ?? '',
            status: project.status,
            excludeWeekends: project.excludeWeekends,
            assigneeIds: project.assignees.map((a) => a.id),
            managerIds: project.managers.map((m) => m.id),
            ownerId: project.owner.id,
          }
        : emptyForm,
    );
  }, [open, project]);

  const save = useSaveMutation(
    async (f: ProjectInput) => {
      const input: Partial<ProjectInput> = { ...f, description: f.description || null };
      if (!managesPeople) {
        delete input.managerIds;
        delete input.ownerId;
      }
      if (project && input.ownerId === project.owner.id) delete input.ownerId;
      if (project) {
        await updateProject(project.id, input);
        return project.id;
      }
      return (await createProject(input as ProjectInput)).id;
    },
    [['projects'], ['project']],
    (id) => {
      onClose();
      onSaved?.(id);
    },
  );

  const ownerId = form.ownerId ?? me.id;
  // Owners must be PM or admin; the previous owner moves to the co-managers so nobody loses access by surprise.
  const ownerOptions = people.filter((u) => u.role === 'PM' || u.role === 'ADMIN' || u.id === ownerId);
  function changeOwner(next: number) {
    const managerIds = (form.managerIds ?? []).filter((id) => id !== next);
    if (!managerIds.includes(ownerId)) managerIds.push(ownerId);
    setForm({ ...form, ownerId: next, managerIds });
  }
  const managerOptions = people
    .filter((u) => u.id !== ownerId)
    .map((u) => ({ value: u.id, label: userName(u), hint: roleLabel(u.role) }));

  async function submit() {
    // Handing your own project to someone else removes your owner rights; ask first.
    if (project && project.owner.id === me.id && form.ownerId !== undefined && form.ownerId !== me.id && me.role !== 'ADMIN') {
      const next = people.find((u) => u.id === form.ownerId);
      if (!(await confirmAction({ text: t('confirmTransferOwner', { name: next ? userName(next) : '' }), confirmText: t('save') }))) return;
    }
    save.mutate(form);
  }

  const picOptions = pics
    .filter((p) => p.isActive || form.assigneeIds.includes(p.id))
    .map((p) => ({ value: p.id, label: p.name, hint: p.departments.map((d) => d.name).join(', ') }));

  return (
    <Modal
      open={open}
      title={project ? t('editProject') : t('createProject')}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
          <Button onClick={submit} disabled={save.isPending || !form.name.trim()}>{t('save')}</Button>
        </>
      }
    >
      <TextField label={t('projectName')} name="projectName" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">{t('description')}</span>
        <textarea
          rows={3}
          className="w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          value={form.description ?? ''}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <SelectField label={t('status')} name="status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
          {/* A new project has no work yet, so it cannot start out completed or archived. */}
          {projectStatuses.filter((s) => project || s === 'ACTIVE' || s === 'ON_HOLD').map((s) => (
            <option key={s} value={s}>{projectStatusLabel(s)}</option>
          ))}
        </SelectField>
        <label className="flex items-end gap-2 pb-2 text-sm">
          <input type="checkbox" checked={form.excludeWeekends} onChange={(e) => setForm({ ...form, excludeWeekends: e.target.checked })} />
          {t('excludeWeekends')}
        </label>
      </div>
      <CheckboxList
        label={t('projectAssignees')}
        options={picOptions}
        value={form.assigneeIds}
        onChange={(assigneeIds) => setForm({ ...form, assigneeIds })}
        emptyText={t('noPicsAskAdmin')}
      />
      {managesPeople && (
        <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3">
          {project && (
            <SelectField label={t('owner')} name="owner" value={ownerId} onChange={(e) => changeOwner(Number(e.target.value))}>
              {ownerOptions.map((u) => (
                <option key={u.id} value={u.id}>{userName(u)} · {roleLabel(u.role)}</option>
              ))}
            </SelectField>
          )}
          <CheckboxList
            label={t('coManagers')}
            options={managerOptions}
            value={form.managerIds ?? []}
            onChange={(managerIds) => setForm({ ...form, managerIds })}
          />
          <p className="text-xs text-slate-500">{t('coManagersHint')}</p>
        </div>
      )}
    </Modal>
  );
}
