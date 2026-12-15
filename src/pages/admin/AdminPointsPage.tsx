import { Gift, Search } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { useAuth } from '@/features/auth/useAuth'
import {
  ledgerDateFmt,
  LEVELS,
  levelLabels,
  pointsFmt,
  pointsTypeLabels,
  signed,
  type PointsEntry,
  type StampEntry,
  type UserLevel,
} from '@/features/points/types'
import { fetchPointsSummary, type PointsSummary } from '@/features/points/usePointsSummary'
import type { Profile } from '@/features/profile/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type UserRow = Pick<Profile, 'id' | 'full_name' | 'member_code' | 'ci' | 'level' | 'status'> & {
  user_balances: { points: number; stamps: number } | null
}

const adminErrors: Record<string, string> = {
  own_account: 'No puedes modificar tu propia cuenta: debe hacerlo otro administrador.',
  insufficient_points: 'El ajuste dejaría el saldo en negativo.',
  invalid_amount: 'Cantidad no válida (máximo 4 decimales, distinta de 0).',
  reason_required: 'Escribe el motivo (mínimo 5 letras).',
  not_admin: 'Solo Mainter puede hacer esto.',
}

/** Panel Mainter: puntos, sellos y niveles de cada usuario. */
export function AdminPointsPage() {
  const [users, setUsers] = useState<UserRow[] | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('profiles')
      .select('id, full_name, member_code, ci, level, status, user_balances(points, stamps)')
      .eq('status', 'aprobado')
      .order('full_name')
      .then(({ data }) => {
        if (active) setUsers((data as unknown as UserRow[]) ?? [])
      })
    return () => {
      active = false
    }
  }, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users ?? []).filter(
      (u) => !q || [u.full_name, u.member_code ?? '', u.ci].some((v) => v.toLowerCase().includes(q)),
    )
  }, [users, query])

  const user = users?.find((u) => u.id === selected)
  if (user) {
    return (
      <UserPoints
        user={user}
        onBack={() => setSelected(null)}
        onChanged={(patch) => setUsers((prev) => prev?.map((u) => (u.id === user.id ? { ...u, ...patch } : u)) ?? null)}
      />
    )
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Puntos y sellos" subtitle="Consultar saldos, ajustar puntos con motivo y cambiar niveles." />
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 mt-0.75 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <input
          type="search"
          placeholder="Buscar por nombre, código o CI"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={cn(inputClass, 'pl-9')}
          aria-label="Buscar usuario"
        />
      </div>
      {!users && <Spinner />}
      {users && visible.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Sin resultados.</p>}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {visible.map((u) => (
          <li key={u.id}>
            <button
              type="button"
              onClick={() => setSelected(u.id)}
              className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left active:bg-slate-50"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{u.full_name}</span>
                <span className="block text-xs text-slate-500">
                  <span className="font-mono">{u.member_code}</span> · {levelLabels[u.level]}
                </span>
              </span>
              <span className="shrink-0 text-right text-sm">
                <span className="block font-semibold text-gree-blue tabular-nums">
                  {pointsFmt.format(Number(u.user_balances?.points ?? 0))} pts
                </span>
                <span className="block text-xs text-slate-500">{u.user_balances?.stamps ?? 0} sellos</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function UserPoints({
  user,
  onBack,
  onChanged,
}: {
  user: UserRow
  onBack: () => void
  onChanged: (patch: Partial<UserRow>) => void
}) {
  const { user: me } = useAuth()
  const [summary, setSummary] = useState<PointsSummary | null>(null)
  const [points, setPoints] = useState<PointsEntry[]>([])
  const [stamps, setStamps] = useState<StampEntry[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const isSelf = me?.id === user.id

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let active = true
    void Promise.all([
      fetchPointsSummary(user.id),
      client.from('points_ledger').select('*').eq('user_id', user.id).order('seq', { ascending: false }).limit(100),
      client.from('stamp_ledger').select('*').eq('user_id', user.id).order('seq', { ascending: false }).limit(100),
    ]).then(([s, p, st]) => {
      if (!active) return
      setSummary(s)
      setPoints(p.data ?? [])
      setStamps(st.data ?? [])
      if (s) onChanged({ user_balances: s.balance })
    })
    return () => {
      active = false
    }
    // onChanged cambia en cada render del padre; solo recargamos por usuario o tras un cambio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, reloadKey])

  return (
    <div className="space-y-5">
      <div>
        <button type="button" onClick={onBack} className="text-sm font-medium text-slate-600">
          ← Volver a la lista
        </button>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{user.full_name}</h1>
        <p className="text-sm text-slate-600">
          <span className="font-mono">{user.member_code}</span> · Nivel {levelLabels[user.level]}
        </p>
      </div>
      {!summary ? (
        <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-gree-blue p-4 text-white">
              <p className="text-xs text-white/70 uppercase">Puntos</p>
              <p className="text-2xl font-bold tabular-nums">{pointsFmt.format(summary.balance.points)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500 uppercase">Sellos</p>
              <p className="text-2xl font-bold text-gree-orange tabular-nums">{summary.balance.stamps}</p>
            </div>
          </div>

          {isSelf ? (
            <p className="text-sm text-slate-500">Es tu propia cuenta: otro administrador debe hacer los ajustes.</p>
          ) : (
            <>
              <AdjustPointsForm userId={user.id} onDone={() => setReloadKey((k) => k + 1)} />
              <LevelForm user={user} onDone={(level) => onChanged({ level })} />
            </>
          )}

          <Milestones summary={summary} onDelivered={() => setReloadKey((k) => k + 1)} />

          <section className="space-y-2">
            <h2 className="font-semibold">Historial de puntos</h2>
            {points.length === 0 && <p className="text-sm text-slate-500">Sin movimientos.</p>}
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
              {points.map((r) => (
                <li key={r.id} className="flex justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block font-medium">{pointsTypeLabels[r.type] ?? r.type}</span>
                    <span className="block text-xs text-slate-600">{r.description}</span>
                    <span className="block text-[11px] text-slate-400">{ledgerDateFmt.format(new Date(r.created_at))}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cn('block font-semibold tabular-nums', Number(r.amount) > 0 ? 'text-emerald-700' : 'text-red-700')}>
                      {signed(Number(r.amount))}
                    </span>
                    <span className="block text-[11px] text-slate-400">Saldo {pointsFmt.format(Number(r.balance_after))}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h2 className="font-semibold">Historial de sellos</h2>
            {stamps.length === 0 && <p className="text-sm text-slate-500">Sin movimientos.</p>}
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
              {stamps.map((r) => (
                <li key={r.id} className="flex justify-between gap-3 px-3 py-2.5">
                  <span className="min-w-0 text-xs text-slate-600">
                    {r.description}
                    <span className="block text-[11px] text-slate-400">{ledgerDateFmt.format(new Date(r.created_at))}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-emerald-700 tabular-nums">{signed(r.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}

function AdjustPointsForm({ userId, onDone }: { userId: string; onDone: () => void }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const value = Number(amount.replace(',', '.'))
  const valid = amount.trim() !== '' && Number.isFinite(value) && value !== 0 && reason.trim().length >= 5

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !valid) return
    setBusy(true)
    setError(null)
    setOk(null)
    const { data, error: err } = await supabase.rpc('admin_adjust_points', {
      p_user_id: userId,
      p_amount: value,
      p_reason: reason.trim(),
    })
    setBusy(false)
    if (err) {
      setError(adminErrors[err.hint ?? ''] ?? 'No se pudo guardar el ajuste.')
      return
    }
    setOk(`Ajuste guardado. Nuevo saldo: ${pointsFmt.format(Number(data))} puntos.`)
    setAmount('')
    setReason('')
    onDone()
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="font-semibold">Ajuste manual de puntos</p>
      <Field id="adj-amount" label="Cantidad" help="Positiva para sumar, negativa para restar (ej. -2,5).">
        <input
          id="adj-amount"
          className={inputClass}
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Field>
      <Field id="adj-reason" label="Motivo (queda registrado)">
        <input id="adj-reason" className={inputClass} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <ErrorAlert message={error} />
      {ok && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      <Button type="submit" variant="secondary" loading={busy} disabled={!valid}>
        Guardar ajuste
      </Button>
    </form>
  )
}

function LevelForm({ user, onDone }: { user: UserRow; onDone: (level: UserLevel) => void }) {
  const [level, setLevel] = useState<UserLevel>(user.level)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valid = level !== user.level && reason.trim().length >= 5

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !valid) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('admin_set_level', {
      p_user_id: user.id,
      p_level: level,
      p_reason: reason.trim(),
    })
    setBusy(false)
    if (err) {
      setError(adminErrors[err.hint ?? ''] ?? 'No se pudo cambiar el nivel.')
      return
    }
    setReason('')
    onDone(level)
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="font-semibold">Nivel</p>
      <p className="text-xs text-slate-500">
        Los requisitos automáticos para Verificado y Embajador están pendientes de definir: por ahora el cambio es
        manual. El nivel afecta el multiplicador de las próximas ventas confirmadas.
      </p>
      <select
        aria-label="Nuevo nivel"
        className={inputClass}
        value={level}
        onChange={(e) => setLevel(e.target.value as UserLevel)}
      >
        {LEVELS.map((l) => (
          <option key={l} value={l}>
            {levelLabels[l]}
          </option>
        ))}
      </select>
      <Field id="level-reason" label="Motivo">
        <input id="level-reason" className={inputClass} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <ErrorAlert message={error} />
      <Button type="submit" variant="outline" loading={busy} disabled={!valid}>
        Cambiar nivel
      </Button>
    </form>
  )
}

function Milestones({ summary, onDelivered }: { summary: PointsSummary; onDelivered: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (summary.achievements.length === 0) return null

  async function deliver(id: string) {
    if (!supabase) return
    setBusy(id)
    setError(null)
    const { error: err } = await supabase.rpc('admin_deliver_milestone', { p_achievement_id: id })
    setBusy(null)
    if (err) setError('No se pudo marcar como entregado.')
    else onDelivered()
  }

  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Hitos alcanzados</h2>
      <ul className="space-y-2">
        {summary.achievements.map((a) => {
          const m = summary.milestones.find((x) => x.id === a.milestone_id)
          return (
            <li key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm">
              <span>
                <span className="block font-medium">
                  {m?.stamps_required} sellos · {m?.reward_name}
                </span>
                <span className="block text-xs text-slate-500">
                  {a.delivered_at ? `Entregado ${ledgerDateFmt.format(new Date(a.delivered_at))}` : 'Pendiente de entrega'}
                </span>
              </span>
              {!a.delivered_at && (
                <Button
                  variant="outline"
                  className="w-auto shrink-0 px-3 py-2 text-sm"
                  loading={busy === a.id}
                  onClick={() => void deliver(a.id)}
                >
                  <Gift className="size-4" aria-hidden />
                  Entregado
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <ErrorAlert message={error} />
    </section>
  )
}
