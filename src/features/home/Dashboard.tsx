import { ChevronRight, Clock3, Gift, Plus, Receipt, ShieldCheck, ShoppingBag, Sparkles, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { PointsSummaryCard } from '@/features/points/PointsSummaryCard'
import { ledgerDateFmt, pointsTypeLabels, signed } from '@/features/points/types'
import { usePointsSummary } from '@/features/points/usePointsSummary'
import type { Profile } from '@/features/profile/types'
import { saleBadge, saleStatusLabels, type SaleStatus } from '@/features/sales/types'
import { useCanRegisterSales } from '@/features/sales/useCanRegisterSales'
import { usePermission } from '@/features/profile/usePermission'
import { retailLevelLabels } from '@/features/retail/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { InstallCard } from '@/pwa/InstallCard'

type Activity =
  | { kind: 'sale'; id: string; date: string; units: number; status: SaleStatus }
  | { kind: 'points'; id: string; date: string; amount: number; label: string }

type SalesStats = { review: number; confirmed: number }

async function fetchActivity(uid: string): Promise<{ items: Activity[]; stats: SalesStats } | null> {
  if (!supabase) return null
  const [sales, points, counts] = await Promise.all([
    supabase.from('sales').select('id, created_at, units, status').eq('user_id', uid).order('created_at', { ascending: false }).limit(5),
    supabase.from('points_ledger').select('id, created_at, amount, type').eq('user_id', uid).order('seq', { ascending: false }).limit(5),
    supabase.from('sales').select('status').eq('user_id', uid),
  ])
  if (sales.error || points.error || counts.error) return null
  const items: Activity[] = [
    ...sales.data.map((s) => ({ kind: 'sale' as const, id: s.id, date: s.created_at, units: s.units, status: s.status })),
    ...points.data.map((p) => ({
      kind: 'points' as const,
      id: p.id,
      date: p.created_at,
      amount: Number(p.amount),
      label: pointsTypeLabels[p.type] ?? p.type,
    })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6)
  const stats = counts.data.reduce<SalesStats>(
    (acc, s) => {
      if (s.status === 'pendiente' || s.status === 'en_auditoria') acc.review++
      if (s.status === 'confirmado') acc.confirmed++
      return acc
    },
    { review: 0, confirmed: 0 },
  )
  return { items, stats }
}

/** Inicio de un usuario aprobado: lo importante a simple vista. */
export function Dashboard({ profile, isAdmin }: { profile: Profile; isAdmin: boolean }) {
  const canRegister = useCanRegisterSales()
  const canRewards = usePermission('rewards.view')
  const canRanking = usePermission('rankings.view')
  const canRetail = usePermission('retail.checkin')
  const firstName = profile.full_name.split(/\s+/)[0]

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">¡Hola, {firstName}!</h1>
          <p className="text-sm text-slate-600">
            Código de socio <span className="font-mono font-semibold text-gree-blue">{profile.member_code}</span>
          </p>
        </div>
      </div>

      <PointsSummaryCard userId={profile.id} level={profile.level} />

      {canRegister && (
        <Link
          to="/ventas/nueva"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-orange px-4 py-4 text-lg font-semibold text-white active:opacity-90"
        >
          <Plus className="size-6" aria-hidden />
          REGISTRAR VENTA
        </Link>
      )}

      {isAdmin && (
        <Link
          to="/admin"
          className="flex items-center gap-3 rounded-xl border border-gree-blue/30 bg-gree-blue/5 p-4 active:bg-gree-blue/10"
        >
          <ShieldCheck className="size-6 shrink-0 text-gree-blue" aria-hidden />
          <span className="flex-1">
            <span className="block font-semibold text-gree-blue">Panel Mainter</span>
            <span className="block text-xs text-slate-600">Usuarios, ventas, inventario, puntos y más</span>
          </span>
          <ChevronRight className="size-5 text-slate-400" aria-hidden />
        </Link>
      )}

      <InstallCard />
      {canRetail && <RetailCard />}
      {canRanking && <RankingCard />}
      {canRegister && <ActivitySection userId={profile.id} />}
      <UpcomingRewards userId={profile.id} />
      {canRewards && <CatalogLink userId={profile.id} />}
    </div>
  )
}

function ActivitySection({ userId }: { userId: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchActivity>> | undefined>(undefined)
  useEffect(() => {
    let active = true
    void fetchActivity(userId).then((d) => {
      if (active) setData(d)
    })
    return () => {
      active = false
    }
  }, [userId])

  if (data === undefined) return <div className="h-32 animate-pulse rounded-xl bg-slate-100" aria-label="Cargando actividad" />
  if (data === null) return <p className="text-sm text-red-700">No se pudo cargar tu actividad.</p>

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Link to="/ventas" className="rounded-xl border border-slate-200 p-3 active:bg-slate-50">
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Clock3 className="size-3.5" aria-hidden />
            En revisión
          </p>
          <p className="text-xl font-bold tabular-nums">{data.stats.review}</p>
        </Link>
        <Link to="/ventas" className="rounded-xl border border-slate-200 p-3 active:bg-slate-50">
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Receipt className="size-3.5" aria-hidden />
            Ventas confirmadas
          </p>
          <p className="text-xl font-bold tabular-nums">{data.stats.confirmed}</p>
        </Link>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Actividad reciente</h2>
        {data.items.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            Todavía no hay actividad. Registra tu primera venta para empezar a sumar puntos y sellos.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {data.items.map((a) => (
              <li key={`${a.kind}-${a.id}`}>
                <Link
                  to={a.kind === 'sale' ? '/ventas' : '/puntos'}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 active:bg-slate-50"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {a.kind === 'sale' ? `Venta de ${a.units} equipo${a.units === 1 ? '' : 's'}` : a.label}
                    </span>
                    <span className="block text-[11px] text-slate-400">{ledgerDateFmt.format(new Date(a.date))}</span>
                  </span>
                  {a.kind === 'sale' ? (
                    <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', saleBadge[a.status])}>
                      {saleStatusLabels[a.status]}
                    </span>
                  ) : (
                    <span className={cn('shrink-0 text-sm font-semibold tabular-nums', a.amount > 0 ? 'text-emerald-700' : 'text-red-700')}>
                      {signed(a.amount)} pts
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function UpcomingRewards({ userId }: { userId: string }) {
  const { summary } = usePointsSummary(userId)
  if (!summary) return null
  const stamps = summary.balance.stamps
  const pendingDelivery = summary.achievements.filter((a) => !a.delivered_at)
  const upcoming = summary.milestones.filter((m) => m.is_active && m.stamps_required > stamps).slice(0, 2)
  if (upcoming.length === 0 && pendingDelivery.length === 0) return null

  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Próximos premios</h2>
      <ul className="space-y-2">
        {pendingDelivery.map((a) => {
          const m = summary.milestones.find((x) => x.id === a.milestone_id)
          return (
            <li key={a.id} className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <Gift className="size-5 shrink-0 text-emerald-700" aria-hidden />
              <span className="text-sm">
                <span className="block font-medium">{m?.reward_name}</span>
                <span className="block text-xs text-slate-600">¡Lo ganaste! Mainter coordinará la entrega.</span>
              </span>
            </li>
          )
        })}
        {upcoming.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
            <Sparkles className="size-5 shrink-0 text-gree-orange" aria-hidden />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-medium">{m.reward_name}</span>
              <span className="block text-xs text-slate-600">
                Con {m.stamps_required} sellos · te faltan {m.stamps_required - stamps}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Acceso al catálogo: cuántos premios activos alcanzan con el saldo actual. */
function CatalogLink({ userId }: { userId: string }) {
  const { summary } = usePointsSummary(userId)
  const [rewards, setRewards] = useState<{ points_cost: number; stock: number | null }[] | null>(null)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('reward_catalog')
      .select('points_cost, stock')
      .eq('is_active', true)
      .then(({ data }) => {
        if (active) setRewards(data ?? [])
      })
    return () => {
      active = false
    }
  }, [])
  if (!rewards || !summary || rewards.length === 0) return null
  const affordable = rewards.filter((r) => Number(r.points_cost) <= summary.balance.points && (r.stock === null || r.stock > 0)).length
  return (
    <Link to="/premios" className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 active:bg-slate-50">
      <Gift className="size-6 shrink-0 text-gree-orange" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Catálogo de premios</span>
        <span className="block text-xs text-slate-600">
          {affordable > 0
            ? `${affordable} premio${affordable === 1 ? '' : 's'} que ya puedes canjear`
            : `${rewards.length} premio${rewards.length === 1 ? '' : 's'} para canjear con tus puntos`}
        </span>
      </span>
      <ChevronRight className="size-5 text-slate-400" aria-hidden />
    </Link>
  )
}

/** Posición en el ranking de la semana en curso. */
function RankingCard() {
  const [state, setState] = useState<{ position: number; units: number } | null | 'none' | undefined>(undefined)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('ranking_week', {}).then(({ data, error }) => {
      if (!active) return
      if (error) return setState(null)
      const me = data.find((r) => r.is_me)
      setState(me ? { position: me.rank_position, units: me.units } : 'none')
    })
    return () => {
      active = false
    }
  }, [])
  if (state === undefined || state === null) return null
  return (
    <Link to="/ranking" className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 active:bg-slate-50">
      <Trophy className="size-6 shrink-0 text-amber-500" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Ranking semanal</span>
        <span className="block text-xs text-slate-600">
          {state === 'none'
            ? 'Aún no sumas equipos confirmados esta semana'
            : `Vas en el puesto #${state.position} con ${state.units} equipo${state.units === 1 ? '' : 's'}`}
        </span>
      </span>
      <ChevronRight className="size-5 text-slate-400" aria-hidden />
    </Link>
  )
}

/** Retail: nivel de la tienda y si falta el check-in de la semana. */
function RetailCard() {
  const [s, setS] = useState<{ level: string | null; checkin: string | null; demos: number; max: number; stores: number } | null>(null)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('retail_store_summary').then(({ data, error }) => {
      if (!active || error || !data) return
      const first = data[0]
      setS({
        level: first?.level ?? null,
        checkin: first?.checkin_status ?? null,
        demos: first?.demos_this_week ?? 0,
        max: first?.demo_max_per_week ?? 3,
        stores: data.length,
      })
    })
    return () => {
      active = false
    }
  }, [])
  if (!s) return null
  const levelText = s.level ? retailLevelLabels[s.level] : 'Sin nivel'
  return (
    <Link to="/retail" className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 active:bg-slate-50">
      <ShoppingBag className="size-6 shrink-0 text-gree-blue" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Retail · {levelText}</span>
        <span className="block text-xs text-slate-600">
          {s.stores === 0
            ? 'Pide a Mainter que te vincule a tu tienda'
            : `${s.checkin ? 'Check-in de la semana hecho' : 'Falta el check-in de esta semana (+2 pts)'} · Demos ${s.demos}/${s.max}`}
        </span>
      </span>
      <ChevronRight className="size-5 text-slate-400" aria-hidden />
    </Link>
  )
}
