import { createBrowserRouter } from 'react-router'
import { AppShell } from '@/components/layout/AppShell'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'
import { SystemStatusPage } from '@/pages/SystemStatusPage'
import { AdminHomePage } from '@/pages/admin/AdminHomePage'
import { AdminInventoryPage } from '@/pages/admin/AdminInventoryPage'
import { AdminStoresPage } from '@/pages/admin/AdminStoresPage'
import { AdminUsersPage } from '@/pages/admin/AdminUsersPage'
import { RequireAdmin } from '@/features/admin/RequireAdmin'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { AdminSalesPage } from '@/pages/admin/AdminSalesPage'
import { AdminPointsPage } from '@/pages/admin/AdminPointsPage'
import { AdminMilestonesPage } from '@/pages/admin/AdminMilestonesPage'
import { MyPointsPage } from '@/pages/points/MyPointsPage'
import { MySalesPage } from '@/pages/sales/MySalesPage'
import { RegisterSalePage } from '@/pages/sales/RegisterSalePage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { ProfilePage } from '@/pages/ProfilePage'
import { RewardsPage } from '@/pages/rewards/RewardsPage'
import { RankingPage } from '@/pages/ranking/RankingPage'
import { RetailPage } from '@/pages/retail/RetailPage'
import { AdminRetailPage } from '@/pages/admin/AdminRetailPage'
import { AdminRankingPage } from '@/pages/admin/AdminRankingPage'
import { AdminRewardsPage } from '@/pages/admin/AdminRewardsPage'
import { AdminRedemptionsPage } from '@/pages/admin/AdminRedemptionsPage'
import { AdminStatsPage } from '@/pages/admin/AdminStatsPage'
import { AdminExportPage } from '@/pages/admin/AdminExportPage'
import { AdminAuditLogPage } from '@/pages/admin/AdminAuditLogPage'
import { AdminSettingsPage } from '@/pages/admin/AdminSettingsPage'
import { AdminAuditPage } from '@/pages/admin/AdminAuditPage'

/**
 * Rutas de la app (usuario y panel Mainter).
 */
export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'ingresar', element: <LoginPage /> },
      { path: 'estado', element: <SystemStatusPage /> },
      {
        path: 'ventas',
        element: (
          <RequireAuth>
            <MySalesPage />
          </RequireAuth>
        ),
      },
      {
        path: 'puntos',
        element: (
          <RequireAuth>
            <MyPointsPage />
          </RequireAuth>
        ),
      },
      {
        path: 'premios',
        element: (
          <RequireAuth>
            <RewardsPage />
          </RequireAuth>
        ),
      },
      {
        path: 'ranking',
        element: (
          <RequireAuth>
            <RankingPage />
          </RequireAuth>
        ),
      },
      {
        path: 'retail',
        element: (
          <RequireAuth>
            <RetailPage />
          </RequireAuth>
        ),
      },
      {
        path: 'perfil',
        element: (
          <RequireAuth>
            <ProfilePage />
          </RequireAuth>
        ),
      },
      {
        path: 'ventas/nueva',
        element: (
          <RequireAuth>
            <RegisterSalePage />
          </RequireAuth>
        ),
      },
      {
        path: 'admin',
        element: <RequireAdmin />,
        children: [
          { index: true, element: <AdminHomePage /> },
          { path: 'usuarios', element: <AdminUsersPage /> },
          { path: 'tiendas', element: <AdminStoresPage /> },
          { path: 'inventario', element: <AdminInventoryPage /> },
          { path: 'ventas', element: <AdminSalesPage /> },
          { path: 'puntos', element: <AdminPointsPage /> },
          { path: 'hitos', element: <AdminMilestonesPage /> },
          { path: 'premios', element: <AdminRewardsPage /> },
          { path: 'canjes', element: <AdminRedemptionsPage /> },
          { path: 'ranking', element: <AdminRankingPage /> },
          { path: 'retail', element: <AdminRetailPage /> },
          { path: 'estadisticas', element: <AdminStatsPage /> },
          { path: 'exportar', element: <AdminExportPage /> },
          { path: 'registro', element: <AdminAuditLogPage /> },
          { path: 'parametros', element: <AdminSettingsPage /> },
          { path: 'auditoria', element: <AdminAuditPage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
