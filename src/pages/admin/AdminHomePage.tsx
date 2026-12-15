import {
  BarChart3,
  ChevronRight,
  Coins,
  Download,
  Gift,
  History,
  Package,
  Receipt,
  ShoppingBag,
  ShieldCheck,
  SlidersHorizontal,
  Stamp,
  Store,
  Ticket,
  Trophy,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { fetchAdminStats, fmtNum, type AdminStats } from '@/features/admin/stats'

type PendingKey = keyof AdminStats['pending']
type Item = { to: string; icon: typeof Users; title: string; text: string; pending?: PendingKey }

const groups: { title: string; items: Item[] }[] = [
  {
    title: 'Revisión diaria',
    items: [
      { to: '/admin/usuarios', icon: Users, title: 'Usuarios', text: 'Aprobar, suspender, tipo de usuario y tiendas.', pending: 'users' },
      { to: '/admin/ventas', icon: Receipt, title: 'Ventas', text: 'Revisar, auditar, confirmar o rechazar ventas.', pending: 'sales' },
      { to: '/admin/canjes', icon: Ticket, title: 'Canjes', text: 'Aprobar, preparar, entregar o rechazar canjes.', pending: 'redemptions' },
      { to: '/admin/retail', icon: ShoppingBag, title: 'Retail', text: 'Check-ins de exhibición, demos y ranking de tiendas.', pending: 'retail' },
    ],
  },
  {
    title: 'Programa',
    items: [
      { to: '/admin/puntos', icon: Coins, title: 'Puntos y sellos', text: 'Saldos, historial, ajustes con motivo, niveles e hitos entregados.', pending: 'milestones' },
      { to: '/admin/premios', icon: Gift, title: 'Catálogo de premios', text: 'Crear premios, puntos, stock, imagen y reglas.' },
      { to: '/admin/hitos', icon: Stamp, title: 'Hitos de sellos', text: 'Premios por juntar sellos.' },
      { to: '/admin/ranking', icon: Trophy, title: 'Ranking semanal', text: 'Posiciones de la semana e historial de ganadores.' },
      { to: '/admin/tiendas', icon: Store, title: 'Tiendas', text: 'Crear tiendas y activarlas o desactivarlas.' },
      { to: '/admin/inventario', icon: Package, title: 'Inventario', text: 'Productos (modelos y BTU), números de serie e importación CSV.' },
    ],
  },
  {
    title: 'Datos y control',
    items: [
      { to: '/admin/auditoria', icon: ShieldCheck, title: 'Auditoría y procesos', text: 'Auditorías, confirmación automática a los 30 días e historial.' },
      { to: '/admin/estadisticas', icon: BarChart3, title: 'Estadísticas', text: 'Usuarios, ventas, equipos, puntos, sellos y canjes.' },
      { to: '/admin/exportar', icon: Download, title: 'Exportar', text: 'Descargar datos para Excel o CSV.' },
      { to: '/admin/registro', icon: History, title: 'Registro de acciones', text: 'Quién hizo cada cambio y cuándo.' },
      { to: '/admin/parametros', icon: SlidersHorizontal, title: 'Parámetros', text: 'Reglas configurables del programa.' },
    ],
  },
]

/** Menú del panel Mainter, con el trabajo pendiente de cada sección. */
export function AdminHomePage() {
  const [stats, setStats] = useState<AdminStats | null>(null)

  useEffect(() => {
    let active = true
    void fetchAdminStats(null, null).then((s) => active && setStats(s))
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Panel Mainter" back={{ to: '/', label: 'Inicio' }} />
      {stats && (
        <Link to="/admin/estadisticas" className="grid grid-cols-3 gap-2 rounded-xl bg-gree-blue p-4 text-white">
          {[
            ['Aprobados', stats.users.aprobado],
            ['Equipos', stats.sales.units_confirmed],
            ['Puntos', stats.points.granted],
          ].map(([label, n]) => (
            <span key={label} className="min-w-0">
              <span className="block truncate text-xl font-semibold tabular-nums">{fmtNum(n)}</span>
              <span className="block text-xs text-white/80">{label}</span>
            </span>
          ))}
        </Link>
      )}
      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{g.title}</h2>
          <ul className="space-y-2">
            {g.items.map(({ to, icon: Icon, title, text, pending }) => {
              const n = pending && stats ? stats.pending[pending] : 0
              return (
                <li key={to}>
                  <Link to={to} className="flex items-center gap-4 rounded-xl border border-slate-200 p-4 active:bg-slate-50">
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gree-blue/10 text-gree-blue">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-semibold text-slate-900">
                        {title}
                        {n > 0 && (
                          <span className="rounded-full bg-gree-orange px-2 py-0.5 text-xs font-semibold text-white" aria-label={`${n} pendientes`}>
                            {n}
                          </span>
                        )}
                      </span>
                      <span className="block text-sm text-slate-600">{text}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
