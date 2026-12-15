import { ChevronRight, Coins, Gift, Package, Receipt, ShoppingBag, Stamp, Store, Ticket, Trophy, Users } from 'lucide-react'
import { Link } from 'react-router'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'

const sections = [
  { to: '/admin/ventas', icon: Receipt, title: 'Ventas', text: 'Revisar, auditar, confirmar o rechazar ventas.' },
  { to: '/admin/puntos', icon: Coins, title: 'Puntos y sellos', text: 'Saldos, historial, ajustes con motivo y niveles.' },
  { to: '/admin/canjes', icon: Ticket, title: 'Canjes', text: 'Aprobar, preparar, entregar o rechazar canjes.' },
  { to: '/admin/premios', icon: Gift, title: 'Catálogo de premios', text: 'Crear premios, puntos, stock, imagen y reglas.' },
  { to: '/admin/retail', icon: ShoppingBag, title: 'Retail', text: 'Check-ins de exhibición, demos y ranking de tiendas.' },
  { to: '/admin/ranking', icon: Trophy, title: 'Ranking semanal', text: 'Posiciones de la semana e historial de ganadores.' },
  { to: '/admin/hitos', icon: Stamp, title: 'Hitos de sellos', text: 'Premios por juntar sellos.' },
  { to: '/admin/usuarios', icon: Users, title: 'Usuarios', text: 'Aprobar, rechazar o suspender participantes.' },
  { to: '/admin/tiendas', icon: Store, title: 'Tiendas', text: 'Crear tiendas y activarlas o desactivarlas.' },
  {
    to: '/admin/inventario',
    icon: Package,
    title: 'Inventario',
    text: 'Productos (modelos y BTU), números de serie e importación CSV.',
  },
]

/** Menú del panel Mainter. Crecerá en la Fase 13. */
export function AdminHomePage() {
  return (
    <div className="space-y-5">
      <AdminPageHeader title="Panel Mainter" back={{ to: '/', label: 'Inicio' }} />
      <ul className="space-y-3">
        {sections.map(({ to, icon: Icon, title, text }) => (
          <li key={to}>
            <Link
              to={to}
              className="flex items-center gap-4 rounded-xl border border-slate-200 p-4 active:bg-slate-50"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-gree-blue/10 text-gree-blue">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">{title}</span>
                <span className="block text-sm text-slate-600">{text}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-slate-400" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
