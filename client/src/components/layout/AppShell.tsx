import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useUiStore } from '../../stores/uiStore';
import { Icon, type IconName } from '../ui/Icon';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { ZoomControl } from './ZoomControl';
import { t } from '../../lib/i18n';
import type { MessageKey } from '../../lib/messages';
import { roleLabel, useAuthStore, type Role } from '../../stores/authStore';

const navItems: { to: string; labelKey: MessageKey; icon: IconName; roles?: Role[] }[] = [
  { to: '/', labelKey: 'nav.dashboard', icon: 'dashboard' },
  { to: '/projects', labelKey: 'nav.projects', icon: 'folder' },
  { to: '/routines', labelKey: 'nav.routines', icon: 'repeat' },
  { to: '/settings', labelKey: 'nav.settings', icon: 'settings', roles: ['ADMIN'] },
];

export function AppShell() {
  const { pathname, search } = useLocation();
  const user = useAuthStore((s) => s.user);
  const setLastPath = useUiStore((s) => s.setLastPath);
  // Remember the open page so signing in again (or opening the login page) returns to it.
  useEffect(() => setLastPath(pathname + search, user?.id ?? null), [pathname, search, user?.id, setLastPath]);
  const logout = useAuthStore((s) => s.logout);
  const visibleItems = navItems.filter((item) => !item.roles || (user && item.roles.includes(user.role)));

  const name = user ? user.displayName || user.username : '';
  const initials = name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();

  // Below the lg breakpoint the sidebar becomes a drawer opened from the top bar.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => setMenuOpen(false), [pathname]);
  // On desktop the sidebar can shrink to an icon rail (remembered); the phone drawer is always full width.
  const collapsedSetting = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const collapsed = collapsedSetting && !menuOpen;
  // Ctrl/Cmd + B toggles it, like most editors.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'b' && !(e.target as HTMLElement).closest('input, textarea, [contenteditable="true"]')) {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleSidebar]);
  /** Hidden in the collapsed rail (desktop only). */
  const label = collapsed ? 'lg:hidden' : '';

  return (
    <div className="flex min-h-[calc(100vh/var(--zoom))]">
      {menuOpen && <div className="animate-fade-in fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setMenuOpen(false)} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-[calc(100vh/var(--zoom))] w-64 shrink-0 flex-col bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 text-slate-300 shadow-2xl transition-[transform,width] duration-200 lg:sticky lg:top-0 lg:translate-x-0 lg:shadow-none ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'lg:w-[4.5rem]' : ''}`}
      >
        <div className={`flex items-center justify-between px-5 py-5 ${collapsed ? 'lg:flex-col lg:gap-3 lg:px-2' : ''}`}>
          <span className="flex items-center gap-2" title={collapsed ? 'Project Gantt' : undefined}>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-sky-400 text-white shadow-lg shadow-indigo-900/40">
              <Icon name="chart" className="h-4.5 w-4.5" />
            </span>
            <span className={`whitespace-nowrap text-base font-semibold text-white ${label}`}>Project Gantt</span>
          </span>
          <span className="flex items-center gap-2">
            <ZoomControl compact={collapsed} />
            <LanguageSwitch dark vertical={collapsed} />
            <button className="rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden" onClick={() => setMenuOpen(false)} aria-label={t('menu.close')}>
              <Icon name="close" className="h-5 w-5" />
            </button>
          </span>
        </div>
        <nav className={`flex flex-col gap-1 ${collapsed ? 'lg:px-2' : 'px-3'} px-3`}>
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              title={collapsed ? t(item.labelKey) : undefined}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${collapsed ? 'lg:justify-center lg:px-0' : ''} ${
                  isActive ? 'bg-white/10 font-medium text-white shadow-inner' : 'hover:bg-white/5 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="animate-scale-in absolute inset-y-2 left-0 w-1 rounded-r bg-gradient-to-b from-indigo-400 to-sky-400" />}
                  <Icon name={item.icon} className={`h-5 w-5 ${isActive ? 'text-sky-300' : 'text-slate-400 group-hover:text-slate-200'}`} />
                  <span className={`whitespace-nowrap ${label}`}>{t(item.labelKey)}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        {user && (
          <div className={`mt-auto border-t border-white/10 px-4 py-4 text-sm ${collapsed ? 'lg:px-2' : ''}`}>
            <div className={`flex items-center gap-3 ${collapsed ? 'lg:justify-center' : ''}`}>
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-xs font-semibold text-white"
                title={collapsed ? `${name} · ${roleLabel(user.role)}` : undefined}
              >
                {initials}
              </span>
              <div className={`min-w-0 ${label}`}>
                <div className="truncate font-medium text-white">{name}</div>
                <div className="text-xs text-slate-400">{roleLabel(user.role)}</div>
              </div>
            </div>
            <div className={`mt-3 flex flex-wrap gap-1 text-xs ${collapsed ? 'lg:flex-col lg:items-center' : ''}`}>
              <Link
                to="/change-password"
                title={collapsed ? t('changePassword') : undefined}
                className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <Icon name="key" className="h-3.5 w-3.5" /> <span className={label}>{t('changePassword')}</span>
              </Link>
              <button
                onClick={logout}
                title={collapsed ? t('logout') : undefined}
                className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-slate-300 hover:bg-rose-500/20 hover:text-rose-200"
              >
                <Icon name="logout" className="h-3.5 w-3.5" /> <span className={label}>{t('logout')}</span>
              </button>
            </div>
          </div>
        )}
        <button
          onClick={toggleSidebar}
          title={`${collapsed ? t('sidebar.expand') : t('sidebar.collapse')} (Ctrl+B)`}
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          className={`hidden items-center gap-2 border-t border-white/10 px-5 py-2.5 text-xs text-slate-400 hover:bg-white/5 hover:text-white lg:flex ${user ? '' : 'mt-auto'} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}
        >
          <Icon name={collapsed ? 'expand' : 'collapse'} className="h-4 w-4" />
          <span className={label}>{t('sidebar.collapse')}</span>
        </button>
      </aside>
      <main className="min-w-0 flex-1">
        <div className="sticky top-0 z-30 flex items-center gap-3 bg-slate-900 px-4 py-3 text-white shadow lg:hidden">
          <button className="rounded-md p-1 hover:bg-white/10" onClick={() => setMenuOpen(true)} aria-label={t('menu.open')}>
            <Icon name="menu" className="h-6 w-6" />
          </button>
          <span className="font-semibold">Project Gantt</span>
        </div>
        <div className="p-4 sm:p-6">
          {/* Keyed by path so every page change plays the enter animation. */}
          <div key={pathname} className="page-enter">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
}
