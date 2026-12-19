import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type SettingsTab = 'users' | 'departments' | 'pics' | 'holidays' | 'general';
export type MilestoneLayout = 'swimlane' | 'timeline';

type UiState = {
  /** Last page opened inside the app (path + query), so sign-in can return to it. */
  lastPath: string;
  /** Who lastPath belongs to; another user signing in starts on the dashboard. */
  lastUserId: number | null;
  settingsTab: SettingsTab;
  /** projectId -> expanded task ids on the Milestones tab */
  milestoneExpanded: Record<number, number[]>;
  /** Milestones tab: rows per topic (swimlane) or one line of diamonds (timeline). */
  milestoneLayout: MilestoneLayout;
  /** Desktop sidebar shrunk to an icon rail. */
  sidebarCollapsed: boolean;
  setLastPath: (path: string, userId: number | null) => void;
  setSettingsTab: (tab: SettingsTab) => void;
  setMilestoneExpanded: (projectId: number, ids: number[]) => void;
  setMilestoneLayout: (layout: MilestoneLayout) => void;
  toggleSidebar: () => void;
};

/** UI choices remembered in localStorage so a reload opens the same page and tab. */
export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      lastPath: '/',
      lastUserId: null,
      settingsTab: 'users',
      milestoneExpanded: {},
      milestoneLayout: 'swimlane',
      sidebarCollapsed: false,
      setLastPath: (lastPath, lastUserId) => set({ lastPath, lastUserId }),
      setSettingsTab: (settingsTab) => set({ settingsTab }),
      setMilestoneExpanded: (projectId, ids) => set((s) => ({ milestoneExpanded: { ...s.milestoneExpanded, [projectId]: ids } })),
      setMilestoneLayout: (milestoneLayout) => set({ milestoneLayout }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    }),
    { name: 'ui' },
  ),
);
