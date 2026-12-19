import { createBrowserRouter } from 'react-router-dom';
import { RequireAuth, RequireRole } from './components/auth/RequireAuth';
import { AppShell } from './components/layout/AppShell';
import { ChangePasswordPage } from './pages/auth/ChangePasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProjectsPage } from './pages/projects/ProjectsPage';
import { RoutinesPage } from './pages/routines/RoutinesPage';
import { SettingsPage } from './pages/settings/SettingsPage';
import { ProjectWorkspacePage } from './pages/workspace/ProjectWorkspacePage';

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/change-password', element: <ChangePasswordPage /> },
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <NotFoundPage crashed />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/projects', element: <ProjectsPage /> },
      { path: '/projects/:id', element: <ProjectWorkspacePage /> },
      { path: '/routines', element: <RoutinesPage /> },
      {
        path: '/settings',
        element: (
          <RequireRole roles={['ADMIN']}>
            <SettingsPage />
          </RequireRole>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
