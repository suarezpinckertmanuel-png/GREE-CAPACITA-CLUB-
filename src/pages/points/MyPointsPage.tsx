import { ArrowLeft, CheckCircle2, Gift, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Spinner } from '@/components/ui/Spinner'
import { useAuth } from '@/features/auth/useAuth'
import {
  ledgerDateFmt,
  levelLabels,
  pointsFmt,
  pointsTypeLabels,
  signed,
  type PointsEntry,
  type StampEntry,
} from '@/features/points/types'
import { usePointsSummary } from '@/features/points/usePointsSummary'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Tab = 'puntos' | 'sellos' | 'hitos'

async function fetchLedgers(uid: string) {
  if (!supabase) return null
  const [p, s] = await Promise.all([
    supabase.from('points_ledger').select('*').eq('user_id', uid).order('seq', { ascending: false }).limit(200),
    supabase.from('stamp_ledger').select('*').eq('user_id', uid).order('seq', { ascending: false }).limit(200),
  ])
  if (p.error || s.error) return null
  return { points: p.data, stamps: s.data }
}

/** Mis puntos: saldo, historial (ledger) de puntos y sellos, e hitos. */
export function MyPointsPage() {
  const { user } = useAuth()
  const { profile } = useMyProfile()
  const { loading, summary } = usePointsSummary(user?.id)
  const [tab, setTab] = useState<Tab>('puntos')
  const [ledgers, setLedgers] = useState<{ points: PointsEntry[]; stamps: StampEntry[] } | null | undefined>(undefined)

  useEffect(() => {
    if (!user) return
    let active = true
    void fetchLedgers(user.id).then((l) => {
      if (active) setLedgers(l)
    })
    return () => {
      active = false
    }
  }, [user])

  if (loading || ledgers === undefined) return <Spinner />
  if (!summary || !ledgers) return <ErrorAlert message="No se pudieron cargar tus puntos." />

  return (
    <div className="space-y-5">
      <div>
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
          <ArrowLeft className="size-4" aria-hidden />
          Inicio
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Mis puntos</h1>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-gree-blue p-4 text-white">
          <p className="text-xs text-white/70 uppercase">Puntos</p>
          <p className="text-2xl font-bold tabular-nums">{pointsFmt.format(summary.balance.points)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500 uppercase">Sellos</p>
          <p className="text-2xl font-bold tabular-nums text-gree-orange">{summary.balance.stamps}</p>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        Nivel: <strong className="text-slate-800">{levelLabels[profile?.level ?? 'registrado']}</strong>. 1 punto equivale a
        USD 1 de valor en el catálogo de premios (no es dinero en efectivo).
      </p>

      <div className="flex gap-2" role="tablist">
        {(['puntos', 'sellos', 'hitos'] as Tab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn(
              'rounded-full px-3.5 py-2 text-sm font-medium capitalize',
              tab === t ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {t === 'puntos' ? 'Puntos' : t === 'sellos' ? 'Sellos' : 'Hitos'}
          </button>
        ))}
      </div>

      {tab === 'puntos' && (
        <LedgerList
          empty="Todavía no tienes movimientos de puntos. Se acreditan cuando una venta queda confirmada."
          rows={ledgers.points.map((r) => ({
            id: r.id,
            label: pointsTypeLabels[r.type] ?? r.type,
            description: r.description,
            amount: Number(r.amount),
            balance: Number(r.balance_after),
            date: r.created_at,
          }))}
        />
      )}
      {tab === 'sellos' && (
        <LedgerList
          empty="Todavía no tienes sellos. Cada equipo confirmado suma 1 sello (máximo 10 por factura)."
          rows={ledgers.stamps.map((r) => ({
            id: r.id,
            label: 'Sellos',
            description: r.description,
            amount: r.amount,
            balance: r.balance_after,
            date: r.created_at,
          }))}
        />
      )}
      {tab === 'hitos' && (
        <ul className="space-y-2">
          {summary.milestones
            .filter((m) => m.is_active || summary.achievements.some((a) => a.milestone_id === m.id))
            .map((m) => {
              const got = summary.achievements.find((a) => a.milestone_id === m.id)
              return (
                <li
                  key={m.id}
                  className={cn(
                    'flex items-center gap-3 rounded-xl border p-3',
                    got ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200',
                  )}
                >
                  {got ? (
                    <CheckCircle2 className="size-6 shrink-0 text-emerald-600" aria-hidden />
                  ) : (
                    <Lock className="size-6 shrink-0 text-slate-300" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {m.stamps_required} sellos · {m.reward_name}
                    </p>
                    <p className="text-xs text-slate-600">
                      {got
                        ? got.delivered_at
                          ? 'Premio entregado'
                          : 'Alcanzado · Mainter coordinará la entrega'
                        : `Te faltan ${Math.max(m.stamps_required - summary.balance.stamps, 0)} sellos`}
                    </p>
                  </div>
                  {got && !got.delivered_at && <Gift className="size-5 shrink-0 text-gree-orange" aria-hidden />}
                </li>
              )
            })}
        </ul>
      )}
    </div>
  )
}

type LedgerRow = { id: string; label: string; description: string; amount: number; balance: number; date: string }

function LedgerList({ rows, empty }: { rows: LedgerRow[]; empty: string }) {
  if (rows.length === 0) return <p className="py-8 text-center text-sm text-slate-500">{empty}</p>
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {rows.map((r) => (
        <li key={r.id} className="flex items-start justify-between gap-3 px-3 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900">{r.label}</p>
            <p className="text-xs text-slate-600">{r.description}</p>
            <p className="text-[11px] text-slate-400">{ledgerDateFmt.format(new Date(r.date))}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className={cn('font-semibold tabular-nums', r.amount > 0 ? 'text-emerald-700' : 'text-red-700')}>
              {signed(r.amount)}
            </p>
            <p className="text-[11px] text-slate-400 tabular-nums">Saldo {pointsFmt.format(r.balance)}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
