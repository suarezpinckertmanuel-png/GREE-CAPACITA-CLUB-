import { Check, PackageCheck, Search, Truck, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { formatPhone } from '@/features/auth/phone'
import { ledgerDateFmt, pointsFmt } from '@/features/points/types'
import {
  redemptionBadge,
  redemptionStatusLabels,
  type Redemption,
  type RedemptionEvent,
  type RedemptionStatus,
} from '@/features/rewards/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Row = Redemption & {
  redemption_events: RedemptionEvent[]
  profiles: { full_name: string; member_code: string | null; phone: string } | null
}
type Filter = 'pendientes' | 'en_proceso' | 'finalizados'
const FILTERS: { key: Filter; label: string; statuses: RedemptionStatus[] }[] = [
  { key: 'pendientes', label: 'Por revisar', statuses: ['solicitado'] },
  { key: 'en_proceso', label: 'En proceso', statuses: ['aprobado', 'preparado'] },
  { key: 'finalizados', label: 'Finalizados', statuses: ['entregado', 'rechazado', 'cancelado'] },
]
type Action = 'aprobar' | 'preparar' | 'entregar' | 'rechazar'
const NEXT: Partial<Record<RedemptionStatus, Action[]>> = {
  solicitado: ['aprobar', 'rechazar'],
  aprobado: ['preparar', 'entregar', 'rechazar'],
  preparado: ['entregar', 'rechazar'],
}
const actionUi: Record<Action, { label: string; icon: typeof Check }> = {
  aprobar: { label: 'Aprobar', icon: Check },
  preparar: { label: 'Marcar preparado', icon: PackageCheck },
  entregar: { label: 'Marcar entregado', icon: Truck },
  rechazar: { label: 'Rechazar', icon: X },
}
const errors: Record<string, string> = {
  own_redemption: 'No puedes gestionar tu propio canje: debe hacerlo otro administrador.',
  invalid_transition: 'Este canje ya cambió de estado. Actualiza la página.',
  reason_required: 'Escribe el motivo (mínimo 5 letras).',
  not_admin: 'Solo Mainter puede gestionar canjes.',
}

async function fetchRows(): Promise<Row[] | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('redemptions')
    .select('*, redemption_events(*), profiles!redemptions_user_id_fkey(full_name, member_code, phone)')
    .order('created_at', { ascending: false })
    .limit(500)
  return error ? null : (data as unknown as Row[])
}

/** Panel Mainter: revisar canjes (aprobar, preparar, entregar o rechazar). */
export function AdminRedemptionsPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [filter, setFilter] = useState<Filter>('pendientes')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    const result = await fetchRows()
    setLoadError(result === null)
    if (result) setRows(result)
  }, [])

  useEffect(() => {
    let active = true
    void fetchRows().then((result) => {
      if (!active) return
      setLoadError(result === null)
      if (result) setRows(result)
    })
    return () => {
      active = false
    }
  }, [])

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { pendientes: 0, en_proceso: 0, finalizados: 0 }
    for (const r of rows ?? []) for (const f of FILTERS) if (f.statuses.includes(r.status)) c[f.key]++
    return c
  }, [rows])

  const visible = useMemo(() => {
    const statuses = FILTERS.find((f) => f.key === filter)?.statuses ?? []
    const q = query.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        statuses.includes(r.status) &&
        (!q ||
          r.reward_name.toLowerCase().includes(q) ||
          r.profiles?.full_name.toLowerCase().includes(q) ||
          r.profiles?.member_code?.toLowerCase().includes(q)),
    )
  }, [rows, filter, query])

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Canjes" subtitle="Pedidos de premios de los participantes." />
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              'rounded-xl px-2 py-2.5 text-xs font-semibold',
              filter === f.key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {f.label} ({counts[f.key]})
          </button>
        ))}
      </div>
      <label className="relative block">
        <span className="sr-only">Buscar</span>
        <Search className="pointer-events-none absolute top-1/2 left-3 mt-0.5 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          className={cn(inputClass, 'pl-9')}
          placeholder="Buscar por premio, nombre o código"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {loadError && <ErrorAlert message="No se pudieron cargar los canjes." />}
      {!rows && !loadError && <Spinner />}
      {rows && visible.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No hay canjes aquí.</p>}
      <ul className="space-y-3">
        {visible.map((r) => (
          <RedemptionAdminCard key={r.id} row={r} onChanged={() => void load()} />
        ))}
      </ul>
    </div>
  )
}

function RedemptionAdminCard({ row, onChanged }: { row: Row; onChanged: () => void }) {
  const [busy, setBusy] = useState<Action | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const events = [...row.redemption_events].sort((a, b) => a.seq - b.seq)
  const actions = NEXT[row.status] ?? []

  async function run(action: Action) {
    if (!supabase) return
    setBusy(action)
    setError(null)
    const { error: err } = await supabase.rpc('admin_update_redemption', {
      p_redemption_id: row.id,
      p_action: action,
      p_note: note.trim() || undefined,
    })
    setBusy(null)
    if (err) {
      setError(errors[err.hint ?? ''] ?? 'No se pudo guardar. Intenta de nuevo.')
      return
    }
    setRejecting(false)
    setNote('')
    onChanged()
  }

  return (
    <li className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {row.quantity > 1 && `${row.quantity} × `}
            {row.reward_name}
          </p>
          <p className="text-sm text-slate-700">
            {row.profiles?.full_name ?? 'Participante'}{' '}
            <span className="font-mono text-xs text-gree-blue">{row.profiles?.member_code}</span>
          </p>
          {row.profiles?.phone && <p className="text-xs text-slate-500">{formatPhone(row.profiles.phone)}</p>}
        </div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', redemptionBadge[row.status])}>
          {redemptionStatusLabels[row.status]}
        </span>
      </div>
      <p className="text-xs text-slate-500">
        {ledgerDateFmt.format(new Date(row.created_at))} · {pointsFmt.format(Number(row.points_total))} pts
        {row.quantity > 1 && ` (${pointsFmt.format(Number(row.points_unit))} c/u)`}
      </p>
      {row.user_note && (
        <p className="rounded-lg bg-slate-50 p-2 text-sm">
          <span className="font-medium">Nota del participante: </span>
          {row.user_note}
        </p>
      )}
      {events.length > 0 && (
        <ol className="space-y-0.5 border-l-2 border-slate-100 pl-3 text-xs text-slate-500">
          {events.map((e) => (
            <li key={e.id}>
              {redemptionStatusLabels[e.status]} · {ledgerDateFmt.format(new Date(e.created_at))}
              {e.note && e.status !== 'solicitado' && ` · ${e.note}`}
            </li>
          ))}
        </ol>
      )}
      {actions.length > 0 && !rejecting && (
        <div className="space-y-2">
          <input
            className={cn(inputClass, 'mt-0 py-2.5 text-sm')}
            placeholder="Nota (opcional): lugar o fecha de entrega"
            aria-label="Nota"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            {actions.map((a) => {
              const { label, icon: Icon } = actionUi[a]
              return (
                <Button
                  key={a}
                  variant={a === 'rechazar' ? 'outline' : 'secondary'}
                  className="py-2.5 text-sm"
                  loading={busy === a}
                  disabled={busy !== null}
                  onClick={() => (a === 'rechazar' ? setRejecting(true) : void run(a))}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </Button>
              )
            })}
          </div>
        </div>
      )}
      {rejecting && (
        <div className="space-y-2 rounded-lg bg-red-50 p-3">
          <label className="block text-sm font-medium" htmlFor={`rej-${row.id}`}>
            Motivo del rechazo (lo verá el participante)
          </label>
          <input
            id={`rej-${row.id}`}
            className={cn(inputClass, 'mt-0 py-2.5 text-sm')}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <p className="text-xs text-slate-600">Se devolverán {pointsFmt.format(Number(row.points_total))} puntos y el stock.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="py-2 text-sm" disabled={busy !== null} onClick={() => setRejecting(false)}>
              Volver
            </Button>
            <Button
              variant="danger"
              className="py-2 text-sm"
              loading={busy === 'rechazar'}
              disabled={note.trim().length < 5}
              onClick={() => void run('rechazar')}
            >
              Confirmar rechazo
            </Button>
          </div>
        </div>
      )}
      <ErrorAlert message={error} />
    </li>
  )
}
