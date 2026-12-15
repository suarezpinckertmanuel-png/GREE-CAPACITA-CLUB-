import type { ComponentType, ReactNode } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { shouldAutoReload } from '@/app/chunkReload'
import { LoadFailed } from '@/app/LoadFailed'
import { AppShell } from '@/components/layout/AppShell'
import { Spinner } from '@/components/ui/Spinner'
import { RequireAdmin } from '@/features/admin/RequireAdmin'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'
import { NotFoundPage } from '@/pages/NotFoundPage'

/**
 * Carga diferida: cada pantalla se descarga recién cuando se abre la primera vez
 * (el inicio y el ingreso vienen incluidos). Así la app abre más rápido en el
 * celular. El Service Worker guarda todas las pantallas para usarlas sin conexión.
 */
function page<M>(load: () => Promise<M>, pick: (m: M) => ComponentType, wrap?: (c: ReactNode) => ReactNode): RouteObject['lazy'] {
  return async () => {
    let mod: M
    try {
      mod = await load()
    } catch {
      if (shouldAutoReload()) window.location.reload()
      return { Component: LoadFailed }
    }
    const Page = pick(mod)
    return { Component: wrap ? () => wrap(<Page />) : Page }
  }
}
const auth = (c: ReactNode) => <RequireAuth>{c}</RequireAuth>

/** Rutas de la app (usuario y panel Mainter). */
export const router = createBrowserRouter([
  {
    element: <AppShell />,
    HydrateFallback: () => <Spinner />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'ingresar', element: <LoginPage /> },
      { path: 'estado', lazy: page(() => import('@/pages/SystemStatusPage'), (m) => m.SystemStatusPage) },
      { path: 'ventas', lazy: page(() => import('@/pages/sales/MySalesPage'), (m) => m.MySalesPage, auth) },
      { path: 'ventas/nueva', lazy: page(() => import('@/pages/sales/RegisterSalePage'), (m) => m.RegisterSalePage, auth) },
      { path: 'puntos', lazy: page(() => import('@/pages/points/MyPointsPage'), (m) => m.MyPointsPage, auth) },
      { path: 'premios', lazy: page(() => import('@/pages/rewards/RewardsPage'), (m) => m.RewardsPage, auth) },
      { path: 'ranking', lazy: page(() => import('@/pages/ranking/RankingPage'), (m) => m.RankingPage, auth) },
      { path: 'retail', lazy: page(() => import('@/pages/retail/RetailPage'), (m) => m.RetailPage, auth) },
      { path: 'perfil', lazy: page(() => import('@/pages/ProfilePage'), (m) => m.ProfilePage, auth) },
      {
        path: 'admin',
        element: <RequireAdmin />,
        children: [
          { index: true, lazy: page(() => import('@/pages/admin/AdminHomePage'), (m) => m.AdminHomePage) },
          { path: 'usuarios', lazy: page(() => import('@/pages/admin/AdminUsersPage'), (m) => m.AdminUsersPage) },
          { path: 'tiendas', lazy: page(() => import('@/pages/admin/AdminStoresPage'), (m) => m.AdminStoresPage) },
          { path: 'inventario', lazy: page(() => import('@/pages/admin/AdminInventoryPage'), (m) => m.AdminInventoryPage) },
          { path: 'ventas', lazy: page(() => import('@/pages/admin/AdminSalesPage'), (m) => m.AdminSalesPage) },
          { path: 'puntos', lazy: page(() => import('@/pages/admin/AdminPointsPage'), (m) => m.AdminPointsPage) },
          { path: 'hitos', lazy: page(() => import('@/pages/admin/AdminMilestonesPage'), (m) => m.AdminMilestonesPage) },
          { path: 'premios', lazy: page(() => import('@/pages/admin/AdminRewardsPage'), (m) => m.AdminRewardsPage) },
          { path: 'canjes', lazy: page(() => import('@/pages/admin/AdminRedemptionsPage'), (m) => m.AdminRedemptionsPage) },
          { path: 'ranking', lazy: page(() => import('@/pages/admin/AdminRankingPage'), (m) => m.AdminRankingPage) },
          { path: 'retail', lazy: page(() => import('@/pages/admin/AdminRetailPage'), (m) => m.AdminRetailPage) },
          { path: 'estadisticas', lazy: page(() => import('@/pages/admin/AdminStatsPage'), (m) => m.AdminStatsPage) },
          { path: 'exportar', lazy: page(() => import('@/pages/admin/AdminExportPage'), (m) => m.AdminExportPage) },
          { path: 'registro', lazy: page(() => import('@/pages/admin/AdminAuditLogPage'), (m) => m.AdminAuditLogPage) },
          { path: 'parametros', lazy: page(() => import('@/pages/admin/AdminSettingsPage'), (m) => m.AdminSettingsPage) },
          { path: 'auditoria', lazy: page(() => import('@/pages/admin/AdminAuditPage'), (m) => m.AdminAuditPage) },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
