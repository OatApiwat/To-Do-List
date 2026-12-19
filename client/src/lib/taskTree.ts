import type { Task } from '../api/projects';
import type { TaskFilter } from '../stores/ganttStore';
import { displayStatus } from './taskStatus';

export function isFilterActive(f: TaskFilter): boolean {
  return f.picIds.length > 0 || f.departmentIds.length > 0 || f.statuses.length > 0 || !!f.from || !!f.to || !!f.text?.trim();
}

function matches(task: Task, f: TaskFilter): boolean {
  const text = f.text?.trim().toLowerCase();
  if (text && !task.name.toLowerCase().includes(text) && !task.wbs.startsWith(text) && !task.remark?.toLowerCase().includes(text)) return false;
  if (f.picIds.length && !task.assignees.some((a) => f.picIds.includes(a.id))) return false;
  if (f.departmentIds.length && !task.assignees.some((a) => a.departments.some((d) => f.departmentIds.includes(d.id)))) {
    return false;
  }
  if (f.statuses.length && !f.statuses.includes(displayStatus(task))) return false;
  // Date range keeps tasks whose plan overlaps the range.
  if (f.from && task.planEnd < f.from) return false;
  if (f.to && task.planStart > f.to) return false;
  return true;
}

/**
 * Tasks arrive depth-first ordered from the API. Returns the rows to draw: children of collapsed
 * tasks are hidden, and with a filter only matching tasks plus their ancestors (for context) remain.
 */
export function visibleRows(tasks: Task[], collapsed: number[], filter: TaskFilter): { task: Task; matched: boolean }[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const filtering = isFilterActive(filter);
  const keep = new Set<number>();
  const matched = new Set<number>();

  if (filtering) {
    for (const task of tasks) {
      if (!matches(task, filter)) continue;
      matched.add(task.id);
      for (let t: Task | undefined = task; t && !keep.has(t.id); t = t.parentId ? byId.get(t.parentId) : undefined) {
        keep.add(t.id);
      }
    }
  }

  // While searching by name, show every match even inside collapsed topics.
  const collapsedSet = new Set(filter.text?.trim() ? [] : collapsed);
  const rows: { task: Task; matched: boolean }[] = [];
  for (const task of tasks) {
    if (filtering && !keep.has(task.id)) continue;
    let hidden = false;
    for (let p = task.parentId ? byId.get(task.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) {
      if (collapsedSet.has(p.id)) {
        hidden = true;
        break;
      }
    }
    if (!hidden) rows.push({ task, matched: !filtering || matched.has(task.id) });
  }
  return rows;
}
