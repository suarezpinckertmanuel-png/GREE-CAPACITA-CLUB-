import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from './useAuth'

/**
 * Protege rutas que requieren sesión iniciada.
 * Se usará a partir de la Fase 4 (todavía no hay pantalla de inicio de sesión).
 * Recordatorio: es solo navegación; la protección real de los datos es RLS.
 */
export function RequireAuth({ children, redirectTo = '/' }: { children: ReactNode; redirectTo?: string }) {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return null
  if (status !== 'signed-in') {
    return <Navigate to={redirectTo} replace state={{ from: location.pathname }} />
  }
  return <>{children}</>
}
