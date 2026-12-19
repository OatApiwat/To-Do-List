import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { alertError, toastSuccess } from '../../lib/notify';
import { useNavigate } from 'react-router-dom';
import { listProjectPlanChanges, listProjects, listTasks } from '../../api/projects';
import { ProjectList } from '../../components/projects/ProjectList';
import { Button } from '../../components/ui/Button';
import { t } from '../../lib/i18n';
import { useAuthStore } from '../../stores/authStore';
import { ProjectFormModal } from './ProjectFormModal';

export function ProjectsPage() {
  const user = useAuthStore((s) => s.user)!;
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data = [], isLoading } = useQuery({ queryKey: ['projects'], queryFn: listProjects });
  const [exporting, setExporting] = useState(false);

  // One Milestone slide per project, in a single PowerPoint file.
  async function exportAllMilestones() {
    setExporting(true);
    try {
      const items = await Promise.all(data.map(async (project) => ({ project, tasks: await listTasks(project.id) })));
      const { exportMilestonePptx } = await import('../../export/exportMilestonePptx');
      await exportMilestonePptx(items, t('milestonesFileName'));
      toastSuccess(t('toast.exported'));
    } catch (error) {
      alertError(error);
    } finally {
      setExporting(false);
    }
  }

  // Executive deck across every visible project.
  async function exportExecutive() {
    setExporting(true);
    try {
      const items = await Promise.all(
        data.map(async (project) => {
          const [tasks, changes] = await Promise.all([listTasks(project.id), listProjectPlanChanges(project.id)]);
          return { project, tasks, changes };
        }),
      );
      const { exportExecutivePptx } = await import('../../export/exportExecutivePptx');
      await exportExecutivePptx(items, { fileName: t('exec.fileName'), preparedBy: user.displayName ?? user.username });
      toastSuccess(t('toast.exported'));
    } catch (error) {
      alertError(error);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('projectsTitle')}</h1>
        <div className="flex flex-wrap gap-2">
          {data.length > 0 && (
            <Button variant="secondary" disabled={exporting} onClick={exportAllMilestones}>
              {exporting ? t('exporting') : t('exportMilestonesAll')}
            </Button>
          )}
          {data.length > 0 && (
            <Button variant="secondary" disabled={exporting} onClick={exportExecutive}>
              ★ {t('exec.button')}
            </Button>
          )}
          {(user.role === 'ADMIN' || user.role === 'PM') && <Button onClick={() => setCreating(true)}>{t('newProjectButton')}</Button>}
        </div>
      </div>
      <ProjectList projects={data} loading={isLoading} />
      <ProjectFormModal open={creating} onClose={() => setCreating(false)} onSaved={(id) => navigate(`/projects/${id}`)} />
    </div>
  );
}
