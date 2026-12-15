import { createBrowserRouter } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'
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
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
