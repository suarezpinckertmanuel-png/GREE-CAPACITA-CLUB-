import type { ReactNode } from 'react'
import { Navigate, Outlet } from 'react-router'
import { Spinner } from '@/components/ui/Spinner'
import { useAuth } from '@/features/auth/useAuth'
import { useMyProfile } from '@/features/profile/my-profile-context'

/**
 * Solo deja ver las pantallas de Mainter a administradores aprobados.
 * Es solo navegación: aunque alguien entrara a la dirección, la base de datos (RLS)
 * no le devolvería datos de otros usuarios ni le dejaría modificarlos.
 */
export function RequireAdmin({ children }: { children?: ReactNode }) {
  const { status } = useAuth()
  const { state, isAdmin } = useMyProfile()
  if (status === 'loading' || (status === 'signed-in' && state !== 'ready' && state !== 'error')) {
    return <Spinner />
  }
  if (!isAdmin) return <Navigate to="/" replace />
  return children ? <>{children}</> : <Outlet />
}
