import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DisplayStatus } from '../lib/taskStatus';

export type Zoom = 'day' | 'week' | 'month';
export type WorkspaceView = 'gantt' | 'milestones';
export type GanttColumnKey = 'no' | 'task' | 'pic' | 'plan' | 'actual' | 'slip' | 'wd' | 'progress' | 'subs' | 'remark' | 'action';
/** Column order in the Gantt grid. The task name column can't be hidden. */
export const ganttColumnKeys: GanttColumnKey[] = ['no', 'task', 'pic', 'plan', 'actual', 'slip', 'wd', 'progress', 'subs', 'remark', 'action'];
export const compactHidden: GanttColumnKey[] = ['pic', 'plan', 'actual', 'slip', 'wd', 'subs', 'remark'];

export type TaskFilter = {
  picIds: number[];
  departmentIds: number[];
  statuses: DisplayStatus[];
  from: string;
  to: string;
  /** Task name or WBS number to search for (optional: older saved filters lack it). */
  text?: string;
};

export const emptyFilter: TaskFilter = { picIds: [], departmentIds: [], statuses: [], from: '', to: '', text: '' };

type GanttState = {
  view: WorkspaceView;
  zoom: Zoom;
  hiddenColumns: GanttColumnKey[];
  collapsed: Record<number, number[]>; // projectId -> collapsed task ids
  filters: Record<number, TaskFilter>;
  /** Widths the user dragged (px); columns without one size automatically. */
  columnWidths: Partial<Record<GanttColumnKey, number>>;
  setColumnWidth: (key: GanttColumnKey, width: number | null) => void;
  resetColumnWidths: () => void;
  setView: (view: WorkspaceView) => void;
  setZoom: (zoom: Zoom) => void;
  toggleColumn: (key: GanttColumnKey) => void;
  setHiddenColumns: (keys: GanttColumnKey[]) => void;
  toggleCollapsed: (projectId: number, taskId: number) => void;
  setCollapsed: (projectId: number, taskIds: number[]) => void;
  setFilter: (projectId: number, filter: TaskFilter) => void;
};

export const useGanttStore = create<GanttState>()(
  persist(
    (set) => ({
      view: 'gantt',
      zoom: 'day',
      hiddenColumns: [],
      collapsed: {},
      filters: {},
      columnWidths: {},
      setColumnWidth: (key, width) =>
        set((s) => {
          const columnWidths = { ...s.columnWidths };
          if (width === null) delete columnWidths[key];
          else columnWidths[key] = width;
          return { columnWidths };
        }),
      resetColumnWidths: () => set({ columnWidths: {} }),
      setView: (view) => set({ view }),
      setZoom: (zoom) => set({ zoom }),
      toggleColumn: (key) =>
        set((s) => ({ hiddenColumns: s.hiddenColumns.includes(key) ? s.hiddenColumns.filter((k) => k !== key) : [...s.hiddenColumns, key] })),
      setHiddenColumns: (keys) => set({ hiddenColumns: keys }),
      toggleCollapsed: (projectId, taskId) =>
        set((s) => {
          const current = s.collapsed[projectId] ?? [];
          const next = current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId];
          return { collapsed: { ...s.collapsed, [projectId]: next } };
        }),
      setCollapsed: (projectId, taskIds) => set((s) => ({ collapsed: { ...s.collapsed, [projectId]: taskIds } })),
      setFilter: (projectId, filter) => set((s) => ({ filters: { ...s.filters, [projectId]: filter } })),
    }),
    { name: 'gantt', partialize: (s) => ({ view: s.view, zoom: s.zoom, hiddenColumns: s.hiddenColumns, collapsed: s.collapsed, filters: s.filters, columnWidths: s.columnWidths }) },
  ),
);
