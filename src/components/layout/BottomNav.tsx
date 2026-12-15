import { Gift, Home, PlusCircle, Receipt, ShieldCheck, ShoppingBag, Star, User, type LucideIcon } from 'lucide-react'
import { NavLink, useLocation } from 'react-router'
import { useAuth } from '@/features/auth/useAuth'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { usePermission } from '@/features/profile/usePermission'
import { useCanRegisterSales } from '@/features/sales/useCanRegisterSales'
import { cn } from '@/lib/utils'

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean; accent?: boolean }

/**
 * Navegación inferior para usuarios aprobados. Solo muestra secciones que ya
 * existen y que el usuario puede usar (el servidor igual vuelve a validar).
 */
export function BottomNav() {
  const { status } = useAuth()
  const { profile, isAdmin } = useMyProfile()
  const canRegister = useCanRegisterSales()
  const canRewards = usePermission('rewards.view')
  const canRetail = usePermission('retail.checkin')
  const { pathname } = useLocation()

  if (status !== 'signed-in' || profile?.status !== 'aprobado') return null
  if (pathname.startsWith('/admin') || pathname === '/ingresar') return null

  // Máximo 5 secciones. Con permiso de venta, "Puntos" se abre desde Inicio.
  const items: Item[] = [{ to: '/', label: 'Inicio', icon: Home, end: true }]
  if (canRegister) {
    items.push(
      { to: '/ventas/nueva', label: 'Registrar', icon: PlusCircle, accent: true },
      { to: '/ventas', label: 'Ventas', icon: Receipt, end: true },
    )
  } else {
    if (canRetail) items.push({ to: '/retail', label: 'Retail', icon: ShoppingBag })
    items.push({ to: '/puntos', label: 'Puntos', icon: Star })
  }
  if (canRewards) items.push({ to: '/premios', label: 'Premios', icon: Gift })
  if (isAdmin) items.push({ to: '/admin', label: 'Panel', icon: ShieldCheck })
  items.push({ to: '/perfil', label: 'Perfil', icon: User })

  return (
    <nav
      aria-label="Navegación principal"
      className="sticky bottom-0 z-10 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="flex">
        {items.map(({ to, label, icon: Icon, end, accent }) => (
          <li key={to} className="flex-1">
            <NavLink
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-medium',
                  isActive ? 'text-gree-blue' : accent ? 'text-gree-orange' : 'text-slate-500',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={cn('size-6', isActive && 'stroke-[2.5]')} aria-hidden />
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
