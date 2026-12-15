import { createBrowserRouter } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'
import { SystemStatusPage } from '@/pages/SystemStatusPage'
import { AdminUsersPage } from '@/pages/admin/AdminUsersPage'
import { RequireAdmin } from '@/features/admin/RequireAdmin'
import { NotFoundPage } from '@/pages/NotFoundPage'

/**
 * Rutas de la app. Las secciones de usuario (/registrar, /historial, /premios,
 * /perfil) y el panel de Mainter (/admin) se añaden en sus fases.
 */
export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'ingresar', element: <LoginPage /> },
      { path: 'estado', element: <SystemStatusPage /> },
      {
        path: 'admin/usuarios',
        element: (
          <RequireAdmin>
            <AdminUsersPage />
          </RequireAdmin>
        ),
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
