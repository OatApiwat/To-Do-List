import { confetti } from '../../lib/confetti';
import { Skeleton } from '../../components/ui/Skeleton';
import { t } from '../../lib/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../../api/client';
import {
  cancelTask,
  completeTask,
  restoreTask,
  createTask,
  deleteProject,
  userName,
  deleteTask,
  getProject,
  listTasks,
  moveTask,
  projectStatusLabel,
  updateTask,
  type Task,
  type TaskInput,
} from '../../api/projects';
import { listDepartments, listHolidays, listPics } from '../../api/settings';
import { GanttBoard, type GanttHandle } from '../../components/gantt/GanttBoard';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Table';
import { formatDate } from '../../lib/format';
import { alertError, confirmAction, promptCancelReason, promptPlanReason, toastSuccess } from '../../lib/notify';
import { isDelayedFor, statusLabel, statusMeta, type DisplayStatus } from '../../lib/taskStatus';
import { currentActualPct } from '../../lib/projectHealth';
import { isFilterActive, visibleRows } from '../../lib/taskTree';
import { useAuthStore } from '../../stores/authStore';
import { emptyFilter, useGanttStore, type WorkspaceView, type Zoom } from '../../stores/ganttStore';
import { statusTone } from '../../components/projects/ProjectList';
import { ProjectFormModal } from '../projects/ProjectFormModal';
import { BaselineMenu } from './BaselineMenu';
import { ColumnMenu } from './ColumnMenu';
import { ExportMenu } from './ExportMenu';
import { FilterBar } from './FilterBar';
import { MilestoneBoard } from './MilestoneBoard';
import { TaskFormModal, type TaskFormTarget } from './TaskFormModal';
import { useDetailsAutoClose } from '../../lib/useDetailsAutoClose';
import type { GanttColumnKey } from '../../stores/ganttStore';

const zooms: Zoom[] = ['day', 'week', 'month'];
const views: WorkspaceView[] = ['gantt', 'milestones'];

export function ProjectWorkspacePage() {
  const projectId = Number(useParams().id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user)!;
  const gantt = useGanttStore();
  const ganttRef = useRef<GanttHandle>(null);
  const [taskForm, setTaskForm] = useState<TaskFormTarget | null>(null);
  const [editingProject, setEditingProject] = useState(false);
  const [autoHidden, setAutoHidden] = useState<GanttColumnKey[]>([]);
  // Phones: search, filters and chart tools fold away so the chart starts near the top of the screen.
  const [toolsOpen, setToolsOpen] = useState(false);
  const legendRef = useDetailsAutoClose();

  const tasksKey = ['project', projectId, 'tasks'];
  const projectQuery = useQuery({ queryKey: ['project', projectId], queryFn: () => getProject(projectId) });
  const tasksQuery = useQuery({ queryKey: tasksKey, queryFn: () => listTasks(projectId) });
  const { data: pics = [] } = useQuery({ queryKey: ['pics'], queryFn: listPics });
  const { data: departments = [] } = useQuery({ queryKey: ['departments'], queryFn: listDepartments });
  const { data: holidays = [] } = useQuery({ queryKey: ['holidays'], queryFn: listHolidays });

  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const collapsed = gantt.collapsed[projectId] ?? [];
  const filter = gantt.filters[projectId] ?? emptyFilter;
  const rows = useMemo(() => visibleRows(tasks, collapsed, filter), [tasks, collapsed, filter]);

  // Daily Task links here with ?task=<id>: open that task straight away so its progress can be reported.
  const [searchParams, setSearchParams] = useSearchParams();
  const focusTaskId = Number(searchParams.get('task')) || null;
  useEffect(() => {
    if (!focusTaskId || !tasksQuery.data || !projectQuery.data) return;
    const task = tasksQuery.data.find((x) => x.id === focusTaskId);
    setSearchParams({}, { replace: true });
    if (task && !task.hasChildren) setTaskForm({ mode: 'edit', task });
  }, [focusTaskId, tasksQuery.data, projectQuery.data, setSearchParams]);

  // Every task mutation answers with the project's full, re-synced task list. Saves run one at a
  // time (a second drag waits for the first), and only the newest response is written to the cache
  // so an older answer cannot snap a newer bar back.
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  const saveSeq = useRef(0);
  const mutation = useMutation({
    mutationFn: (fn: () => Promise<Task[]>) => {
      const seq = ++saveSeq.current;
      const run = saveChain.current.then(fn).then((updated) => ({ updated, seq }));
      saveChain.current = run.catch(() => undefined);
      return run;
    },
    onSuccess: ({ updated, seq }) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['daily-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['plan-history'] });
      if (seq !== saveSeq.current) return; // a newer save is on its way and will bring the latest list
      // A little celebration when a leaf task has just been finished.
      const before = new Map((queryClient.getQueryData<Task[]>(tasksKey) ?? []).map((x) => [x.id, x.status]));
      if (updated.some((x) => !x.hasChildren && x.status === 'DONE' && before.has(x.id) && before.get(x.id) !== 'DONE')) {
        confetti();
      }
      queryClient.setQueryData(tasksKey, updated);
    },
    onError: (error) => {
      alertError(error);
      queryClient.invalidateQueries({ queryKey: tasksKey });
      // e.g. someone else saved a baseline, so plan changes now need a reason.
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
    },
  });
  /** Runs one save; `onDone` belongs to this save only (TanStack drops callbacks of overlapped mutate calls). */
  const save = (fn: () => Promise<Task[]>, onDone?: () => void, onFail?: () => void) =>
    mutation.mutateAsync(fn).then(
      () => onDone?.(),
      () => onFail?.(),
    );

  // Undo: each saved plan move or edit pushes the values needed to put it back.
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  useEffect(() => setUndoStack([]), [projectId]);
  const undoRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement;
      // Leave Ctrl+Z to text fields and to open dialogs.
      if (target.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('.swal2-popup:not(.swal2-toast), [role="dialog"]')) return;
      e.preventDefault();
      undoRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const pushUndo = (entry: UndoEntry | null) => entry && setUndoStack((stack) => [...stack.slice(-19), entry]);

  if (projectQuery.isError) {
    return (
      <div>
        <p className="text-red-600">{getErrorMessage(projectQuery.error)}</p>
        <Link to="/projects" className="text-sm text-blue-600 hover:underline">{t('backToProjects')}</Link>
      </div>
    );
  }
  const project = projectQuery.data;
  if (!project)
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-[60vh] w-full rounded-xl" />
      </div>
    );
  // Done and archived projects are closed: the plan is read-only until the project is set back to Active.
  const locked = project.status === 'DONE' || project.status === 'ARCHIVED';
  const canManage = project.canManage && !locked;

  const canUpdateProgress = (task: Task) =>
    user.role !== 'EXECUTIVE' && !locked && !task.hasChildren && task.assignees.some((a) => a.userId === user.id);
  const canUndo = user.role !== 'EXECUTIVE' && !locked;

  // After a baseline is saved, every plan change needs a reason (kept in the task's history).
  const planSummary = (task: Task, planStart: string, planEnd: string) =>
    t('reason.summary', {
      name: task.name,
      from: `${formatDate(task.planStart)} – ${formatDate(task.planEnd)}`,
      to: `${formatDate(planStart)} – ${formatDate(planEnd)}`,
    });

  async function submitTask(input: TaskInput) {
    if (!taskForm) return;
    if (taskForm.mode === 'edit' && project!.baselineAt && input.planStart && input.planEnd) {
      const task = taskForm.task;
      if (input.planStart !== task.planStart || input.planEnd !== task.planEnd) {
        const reason = await promptPlanReason(planSummary(task, input.planStart, input.planEnd));
        if (reason === null) return;
        input.reason = reason;
      }
    }
    const done = () => {
      setTaskForm(null);
      toastSuccess(t('toast.saved'));
    };
    if (taskForm.mode === 'create') save(() => createTask(projectId, input), done);
    else {
      const task = taskForm.task;
      const entry = undoEntry(task, input, canManage, t('undo.edit', { name: task.name }));
      save(() => updateTask(task.id, input), () => {
        done();
        pushUndo(entry);
      });
    }
  }

  async function changeDates(task: Task, planStart: string, planEnd: string) {
    // Show the new position immediately; the server response then brings parent re-sync.
    const before = queryClient.getQueryData<Task[]>(tasksKey);
    queryClient.setQueryData<Task[]>(tasksKey, (old) => old?.map((x) => (x.id === task.id ? { ...x, planStart, planEnd, isDelayed: isDelayedFor(x.status, planEnd) } : x)));
    let reason: string | undefined;
    if (project!.baselineAt) {
      const answer = await promptPlanReason(planSummary(task, planStart, planEnd));
      if (answer === null) {
        queryClient.setQueryData(tasksKey, before); // cancelled: put the bar back
        return;
      }
      reason = answer;
    }
    const entry = undoEntry(task, { planStart, planEnd }, canManage, t('undo.move', { name: task.name }));
    save(() => updateTask(task.id, { planStart, planEnd, reason }), () => {
      toastSuccess(t('toast.saved'));
      pushUndo(entry);
    });
  }

  function reorderTask(task: Task, index: number) {
    const from = tasks.filter((x) => x.parentId === task.parentId).findIndex((x) => x.id === task.id);
    save(() => moveTask(task.id, index), () => pushUndo({ taskId: task.id, label: t('undo.reorder', { name: task.name }), index: from }));
  }

  function undoLast() {
    const entry = undoStack.at(-1);
    if (!entry || mutation.isPending) return;
    // The entry is dropped even when the undo fails (e.g. the task was deleted), so Undo never gets stuck on it.
    const drop = () => setUndoStack((stack) => stack.filter((x) => x !== entry));
    let run: () => Promise<Task[]>;
    if ('index' in entry) run = () => moveTask(entry.taskId, entry.index);
    else {
      const input: TaskInput = { ...entry.input };
      // Undoing a plan change is itself a plan change, so it carries a reason once a baseline exists.
      if (project!.baselineAt && input.planStart) input.reason = t('undo.reason');
      run = () => updateTask(entry.taskId, input);
    }
    save(run, () => {
      drop();
      toastSuccess(t('undo.done'));
    }, drop);
  }
  undoRef.current = undoLast;
  const lastUndo = undoStack.at(-1);

  const parentIds = tasks.filter((x) => x.hasChildren).map((x) => x.id);
  const allLeaves = tasks.filter((x) => !x.hasChildren);
  // Cancelled work is not delivered, so it is counted on its own and left out of the rest.
  const leafTasks = allLeaves.filter((x) => x.status !== 'CANCELLED');
  const counts = {
    cancelled: allLeaves.length - leafTasks.length,
    total: leafTasks.length,
    done: leafTasks.filter((x) => x.status === 'DONE').length,
    delayed: leafTasks.filter((x) => x.isDelayed).length,
    progress: Math.round(currentActualPct(tasks)),
  };

  return (
    // Laptops and larger: the page fits the window and the chart fills the rest. Phones and tablets:
    // the page scrolls and the chart gets most of the screen height of its own.
    <div className="flex flex-col gap-3 lg:h-[calc(100vh/var(--zoom)-3rem)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/projects" className="text-xs text-blue-600 hover:underline">{t('backToProjects')}</Link>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            {project.name}
            <Badge tone={statusTone[project.status]}>{projectStatusLabel(project.status)}</Badge>
          </h1>
          {locked && <p className="mt-1 text-xs text-amber-700">{t('projectLockedHint')}</p>}
          {/* Description, owner and people: folded into one line so the chart keeps the screen. */}
          <details className="group mt-1">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700">
              <span className="transition-transform group-open:rotate-90">▸</span>
              <span>{t('owner')}</span>
              <span className="font-medium text-indigo-700">{userName(project.owner)}</span>
              <span className="text-slate-300">·</span>
              <span>{t('projectInfo.people', { n: project.assignees.length })}</span>
              {user.role === 'EXECUTIVE' && <Badge tone="amber">{t('readOnly')}</Badge>}
            </summary>
          {project.description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{project.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500">{t('owner')}</span>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">{userName(project.owner)}</span>
            {project.managers.length > 0 && (
              <>
                <span className="ml-2 text-slate-500">{t('coManagers')}</span>
                {project.managers.map((m) => (
                  <span key={m.id} className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">{userName(m)}</span>
                ))}
              </>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500">{t('assignees')}</span>
            {project.assignees.length === 0 && <span className="text-slate-400">-</span>}
            {project.assignees.map((a) => (
              <span key={a.id} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700" title={a.departments.map((d) => d.name).join(', ')}>
                {a.name}
                {a.departments.length > 0 && <span className="text-slate-400"> · {a.departments.map((d) => d.name).join(', ')}</span>}
              </span>
            ))}
          </div>
          </details>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-2 flex gap-3 text-xs text-slate-600" title={t('countsHint')}>
            {counts.total > 0 && <span className="font-semibold text-indigo-700">{t('overallPct', { n: counts.progress })}</span>}
            <span>{t('countTasks', { n: counts.total })}</span>
            <span className="text-green-700">{t('countDone', { n: counts.done })}</span>
            <span className="text-red-600">{t('countDelayed', { n: counts.delayed })}</span>
            {counts.cancelled > 0 && <span className="text-stone-500">{t('countCancelled', { n: counts.cancelled })}</span>}
          </div>
          <BaselineMenu project={project} readOnly={locked} />
          <ExportMenu project={project} tasks={tasks} />
          {project.canManage && <Button variant="secondary" onClick={() => setEditingProject(true)}>{t('editProject')}</Button>}
          {project.isOwner && (
            <>
              <Button
                variant="secondary"
                className="text-red-600"
                onClick={async () => {
                  if (!(await confirmAction({ text: t('confirmDeleteProject', { name: project.name }), confirmText: t('delete'), danger: true }))) return;
                  try {
                    await deleteProject(project.id);
                    queryClient.invalidateQueries({ queryKey: ['projects'] });
                    toastSuccess(t('toast.deleted'));
                    navigate('/projects');
                  } catch (e) {
                    alertError(e);
                  }
                }}
              >
                {t('delete')}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg bg-slate-200 p-0.5 text-sm">
          {views.map((v) => (
            <button
              key={v}
              onClick={() => gantt.setView(v)}
              className={`rounded-md px-4 py-1 font-medium ${gantt.view === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {t(`view.${v}` as const)}
            </button>
          ))}
        </div>
        {gantt.view === 'milestones' && canManage && <Button onClick={() => setTaskForm({ mode: 'create', parent: null })}>{t('addTask')}</Button>}
      </div>

      {gantt.view === 'gantt' && (
        <>
        <div className="flex items-center gap-2 text-sm sm:hidden">
          <button
            className={`flex items-center gap-1 rounded-md border px-3 py-1.5 ${toolsOpen || isFilterActive(filter) ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-300 bg-white'}`}
            aria-expanded={toolsOpen}
            onClick={() => setToolsOpen((open) => !open)}
          >
            <Icon name="search" className="h-4 w-4" /> {t('tools.toggle')}
            {isFilterActive(filter) && <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />}
            <span className="text-xs">{toolsOpen ? '▴' : '▾'}</span>
          </button>
          <button className="rounded-md border border-slate-300 bg-white px-3 py-1.5" onClick={() => ganttRef.current?.scrollToToday()}>{t('todayButton')}</button>
          {canManage && <Button className="ml-auto" onClick={() => setTaskForm({ mode: 'create', parent: null })}>{t('addTask')}</Button>}
        </div>
        <div className={`${toolsOpen ? 'flex' : 'hidden sm:flex'} flex-wrap items-center justify-between gap-2`}>
          <FilterBar filter={filter} onChange={(f) => gantt.setFilter(projectId, f)} pics={pics} departments={departments} />
          <div className="flex flex-wrap items-center gap-2 whitespace-nowrap text-sm">
            {canUndo && (
              <button
                className="flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={!lastUndo || mutation.isPending}
                onClick={undoLast}
                title={lastUndo ? t('undo.title', { action: lastUndo.label }) : t('undo.button')}
              >
                <Icon name="undo" className="h-4 w-4" /> {t('undo.button')}
              </button>
            )}
            <button className="hidden rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50 sm:block" onClick={() => ganttRef.current?.scrollToToday()}>{t('todayButton')}</button>
            <div className="flex shrink-0 overflow-hidden rounded-md border border-slate-300">
              {zooms.map((z) => (
                <button key={z} onClick={() => gantt.setZoom(z)} className={`px-3 py-1 ${gantt.zoom === z ? 'bg-slate-800 text-white' : 'bg-white hover:bg-slate-50'}`}>
                  {t(`zoom.${z}` as const)}
                </button>
              ))}
            </div>
            <button className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50" onClick={() => gantt.setCollapsed(projectId, [])}>{t('expandAll')}</button>
            <button className="rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50" onClick={() => gantt.setCollapsed(projectId, parentIds)}>{t('collapseAll')}</button>
            <details ref={legendRef} className="relative">
              <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1 hover:bg-slate-50">
                {t('legend.button')} <span className="text-xs">▾</span>
              </summary>
              <div className="absolute right-0 z-40 mt-1 w-72 space-y-1.5 whitespace-normal rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-600 shadow-lg">
                <span className="flex items-center gap-2"><span className="inline-block h-2.5 w-5 rounded-full border border-sky-400 bg-sky-100" /> {t('plan')}</span>
                {project.baselineAt && <span className="flex items-center gap-2"><span className="inline-block h-[3px] w-5 rounded-full bg-violet-400" /> {t('baseline.legend')}</span>}
                <span className="flex items-center gap-2"><span className="inline-block h-3 w-5 rounded-sm border border-rose-200 bg-rose-100" /> {t('holiday')}</span>
                {project.excludeWeekends && <span className="flex items-center gap-2"><span className="inline-block h-3 w-5 rounded-sm border border-slate-200 bg-slate-50" /> {t('legend.weekend')}</span>}
                {(Object.keys(statusMeta) as DisplayStatus[]).map((key) => (
                  <span key={key} className="flex items-center gap-2"><span className={`inline-block h-2.5 w-5 rounded-full ${statusMeta[key].fill}`} /> {t('actualWithStatus', { status: statusLabel(key) })}</span>
                ))}
                {canManage && <p className="border-t border-slate-100 pt-1.5 text-slate-500">{t('dragHint')}</p>}
                {canManage && <p className="text-slate-500">{t('reorderLegend')}</p>}
              </div>
            </details>
            <ColumnMenu autoHidden={autoHidden} />
            {canManage && <Button className="hidden sm:block" onClick={() => setTaskForm({ mode: 'create', parent: null })}>{t('addTask')}</Button>}
          </div>
        </div>

        </>
      )}

      <div className="h-[calc(100dvh-6rem)] min-h-[420px] lg:h-auto lg:min-h-0 lg:flex-1">
        {tasksQuery.isLoading ? (
          <p className="text-slate-400">{t('loadingTasks')}</p>
        ) : tasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
            {t('noTasks')} {canManage && t('noTasksHint')}
          </div>
        ) : gantt.view === 'milestones' ? (
          <MilestoneBoard
            projectId={projectId}
            tasks={tasks}
            canEdit={(task) => canManage || canUpdateProgress(task)}
            onEdit={(task) => setTaskForm({ mode: 'edit', task })}
          />
        ) : (
          <GanttBoard
            ref={ganttRef}
            allTasks={tasks}
            rows={rows}
            holidays={holidays}
            excludeWeekends={project.excludeWeekends}
            zoom={gantt.zoom}
            hiddenColumns={gantt.hiddenColumns}
            collapsed={collapsed}
            canManage={canManage}
            canUpdateProgress={canUpdateProgress}
            onToggle={(id) => gantt.toggleCollapsed(projectId, id)}
            onAddChild={(task) => setTaskForm({ mode: 'create', parent: task })}
            onEdit={(task) => setTaskForm({ mode: 'edit', task })}
            onComplete={async (task) => {
              const text = t(task.hasChildren ? 'confirmCompleteWithChildren' : 'confirmComplete', { name: task.name });
              if (await confirmAction({ text, confirmText: t('completeTask') })) {
                save(() => completeTask(task.id), () => toastSuccess(t('toast.completed')));
              }
            }}
            onDelete={async (task) => {
              const text = t(task.hasChildren ? 'confirmDeleteTaskWithChildren' : 'confirmDeleteTask', { name: task.name });
              if (await confirmAction({ text, confirmText: t('delete'), danger: true })) {
                save(() => deleteTask(task.id), () => toastSuccess(t('toast.deleted')));
              }
            }}
            onCancelTask={async (task) => {
              const reason = await promptCancelReason(task.name, task.hasChildren);
              if (reason !== null) save(() => cancelTask(task.id, reason), () => toastSuccess(t('cancel.done')));
            }}
            onRestoreTask={async (task) => {
              if (await confirmAction({ text: t('cancel.restoreConfirm', { name: task.name }), confirmText: t('cancel.restore') })) {
                save(() => restoreTask(task.id), () => toastSuccess(t('cancel.restored')));
              }
            }}
            onDatesChange={changeDates}
            canReorder={!isFilterActive(filter)}
            onReorder={reorderTask}
            onAutoHiddenChange={setAutoHidden}
          />
        )}
      </div>
      {tasks.length > 0 && (
        <p className="text-xs text-slate-400">
          {t('projectPlanRange', {
            from: formatDate(tasks.map((task) => task.planStart).sort()[0]),
            to: formatDate(tasks.filter((task) => task.parentId === null).map((task) => task.planEnd).sort().at(-1)),
          })}
        </p>
      )}

      <TaskFormModal
        target={taskForm}
        projectId={project.id}
        pics={pics}
        canManage={canManage}
        saving={mutation.isPending}
        onClose={() => setTaskForm(null)}
        onSubmit={submitTask}
      />
      <ProjectFormModal open={editingProject} project={project} onClose={() => setEditingProject(false)} />
    </div>
  );
}

/** Undo either re-sends the old field values or puts the task back at its old position among its siblings. */
type UndoEntry = { taskId: number; label: string } & ({ input: TaskInput } | { index: number });

/**
 * The update that puts back what `input` is about to change on `task`, or null when nothing
 * changes. People who only report progress get a progress-only undo (that is all they may send).
 */
function undoEntry(task: Task, input: TaskInput, canManage: boolean, label: string): UndoEntry | null {
  const back: TaskInput = {};
  if (input.progress !== undefined && input.progress !== task.progress) {
    back.progress = task.progress;
    // Progress also stamps actual dates on the server, so restore those too.
    if (canManage) {
      back.actualStart = task.actualStart;
      back.actualEnd = task.actualEnd;
    }
  }
  // Assignees may change the remark too.
    if (input.remark !== undefined && (input.remark || null) !== task.remark) back.remark = task.remark;
  if (canManage) {
    if (input.name !== undefined && input.name !== task.name) back.name = task.name;
    if ((input.planStart !== undefined && input.planStart !== task.planStart) || (input.planEnd !== undefined && input.planEnd !== task.planEnd)) {
      back.planStart = task.planStart;
      back.planEnd = task.planEnd;
    }
    if (input.actualStart !== undefined && input.actualStart !== task.actualStart) back.actualStart = task.actualStart;
    if (input.actualEnd !== undefined && input.actualEnd !== task.actualEnd) back.actualEnd = task.actualEnd;
    const before = task.assignees.map((a) => a.id).sort().join();
    if (input.assigneeIds && [...input.assigneeIds].sort().join() !== before) back.assigneeIds = task.assignees.map((a) => a.id);
  }
  return Object.keys(back).length ? { taskId: task.id, label, input: back } : null;
}
