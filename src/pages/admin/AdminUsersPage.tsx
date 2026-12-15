import { ArrowLeft, Ban, Check, RotateCcw, Search, Settings2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { formatPhone } from '@/features/auth/phone'
import { UserEditor } from '@/features/admin/UserEditor'
import { useAuth } from '@/features/auth/useAuth'
import { statusLabels, type ApprovalStatus, type Profile } from '@/features/profile/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Row = Profile & { roles: { name: string } | null; stores: { name: string } | null }
type Filter = ApprovalStatus | 'todos'

const FILTERS: Filter[] = ['pendiente', 'aprobado', 'suspendido', 'rechazado', 'todos']
const REASON_MIN = 5

const badge: Record<ApprovalStatus, string> = {
  pendiente: 'bg-amber-100 text-amber-800',
  aprobado: 'bg-emerald-100 text-emerald-800',
  suspendido: 'bg-red-100 text-red-800',
  rechazado: 'bg-slate-200 text-slate-700',
}

const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' })

async function fetchUsers(): Promise<Row[] | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('*, roles(name), stores!primary_store_id(name)')
    .order('created_at', { ascending: false })
  return error ? null : data
}

/** Panel Mainter: revisar, aprobar, rechazar y suspender usuarios. */
export function AdminUsersPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [filter, setFilter] = useState<Filter>('pendiente')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    const result = await fetchUsers()
    setLoadError(result === null)
    if (result) setRows(result)
  }, [])

  useEffect(() => {
    let active = true
    void fetchUsers().then((result) => {
      if (!active) return
      setLoadError(result === null)
      if (result) setRows(result)
    })
    return () => {
      active = false
    }
  }, [])

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { pendiente: 0, aprobado: 0, suspendido: 0, rechazado: 0, todos: 0 }
    for (const r of rows ?? []) {
      c[r.status]++
      c.todos++
    }
    return c
  }, [rows])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        (filter === 'todos' || r.status === filter) &&
        (!q || [r.full_name, r.ci, r.phone, r.member_code ?? '', r.city].some((v) => v.toLowerCase().includes(q))),
    )
  }, [rows, filter, query])

  function replaceRow(updated: Row) {
    setRows((prev) => prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null)
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
          <ArrowLeft className="size-4" aria-hidden />
          Panel Mainter
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Usuarios</h1>
        <p className="text-sm text-slate-600">Aprobar, rechazar o suspender participantes, y cambiar su tipo y tiendas.</p>
      </div>

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-2 text-sm font-medium',
              filter === f ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {f === 'todos' ? 'Todos' : `${statusLabels[f]}s`} ({counts[f]})
          </button>
        ))}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 mt-0.75 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <input
          type="search"
          placeholder="Buscar por nombre, CI, celular o código"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={cn(inputClass, 'pl-9')}
          aria-label="Buscar usuarios"
        />
      </div>

      {loadError && (
        <div className="space-y-3">
          <ErrorAlert message="No se pudieron cargar los usuarios." />
          <Button variant="secondary" onClick={() => void load()}>
            Reintentar
          </Button>
        </div>
      )}
      {!rows && !loadError && <Spinner />}
      {rows && visible.length === 0 && (
        <p className="py-10 text-center text-sm text-slate-500">No hay usuarios en esta lista.</p>
      )}

      <ul className="space-y-3">
        {visible.map((r) => (
          <UserCard key={r.id} row={r} isSelf={r.id === user?.id} onUpdated={replaceRow} />
        ))}
      </ul>
    </div>
  )
}

type Action = { to: ApprovalStatus; label: string; needsReason: boolean }

function actionsFor(status: ApprovalStatus): Action[] {
  switch (status) {
    case 'pendiente':
      return [
        { to: 'aprobado', label: 'Aprobar', needsReason: false },
        { to: 'rechazado', label: 'Rechazar', needsReason: true },
      ]
    case 'aprobado':
      return [{ to: 'suspendido', label: 'Suspender', needsReason: true }]
    case 'suspendido':
      return [{ to: 'aprobado', label: 'Reactivar', needsReason: false }]
    case 'rechazado':
      return [{ to: 'aprobado', label: 'Aprobar', needsReason: false }]
  }
}

const actionIcon: Record<ApprovalStatus, typeof Check> = {
  aprobado: Check,
  rechazado: X,
  suspendido: Ban,
  pendiente: RotateCcw,
}

function UserCard({ row, isSelf, onUpdated }: { row: Row; isSelf: boolean; onUpdated: (r: Row) => void }) {
  const [pending, setPending] = useState<Action | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  async function reload() {
    if (!supabase) return
    const { data } = await supabase.from('profiles').select('*, roles(name), stores!primary_store_id(name)').eq('id', row.id).single()
    setEditing(false)
    if (data) onUpdated(data)
  }

  async function apply(action: Action) {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('profiles')
      .update({ status: action.to, status_reason: action.needsReason ? reason.trim() : null })
      .eq('id', row.id)
      .select('*, roles(name), stores!primary_store_id(name)')
      .single()
    setBusy(false)
    if (err) {
      setError('No se pudo guardar el cambio. Inténtalo de nuevo.')
      return
    }
    setPending(null)
    setReason('')
    onUpdated(data)
  }

  return (
    <li className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{row.full_name}</p>
          <p className="text-sm text-slate-600">
            CI {row.ci} · {formatPhone(row.phone)}
          </p>
        </div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', badge[row.status])}>
          {statusLabels[row.status]}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        <dt className="text-slate-400">Tipo</dt>
        <dd>{row.roles?.name ?? row.role_code}</dd>
        <dt className="text-slate-400">Ciudad</dt>
        <dd>{row.city}</dd>
        {row.stores && (
          <>
            <dt className="text-slate-400">Tienda</dt>
            <dd>{row.stores.name}</dd>
          </>
        )}
        {row.member_code && (
          <>
            <dt className="text-slate-400">Código</dt>
            <dd className="font-mono">{row.member_code}</dd>
          </>
        )}
        <dt className="text-slate-400">Registro</dt>
        <dd>{dateFmt.format(new Date(row.created_at))}</dd>
        {row.status_reason && row.status !== 'pendiente' && (
          <>
            <dt className="text-slate-400">Motivo</dt>
            <dd>{row.status_reason}</dd>
          </>
        )}
      </dl>

      {isSelf ? (
        <p className="mt-3 text-xs text-slate-500">Esta es tu cuenta: no puedes cambiar tu propio estado.</p>
      ) : pending ? (
        <div className="mt-4 space-y-3">
          <label htmlFor={`reason-${row.id}`} className="text-sm font-medium text-slate-700">
            Motivo ({pending.label.toLowerCase()}) · lo verá el usuario
          </label>
          <textarea
            id={`reason-${row.id}`}
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={cn(inputClass, 'resize-none')}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setPending(null)} disabled={busy}>
              Cancelar
            </Button>
            <Button
              variant="secondary"
              loading={busy}
              disabled={reason.trim().length < REASON_MIN}
              onClick={() => void apply(pending)}
            >
              Confirmar
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {actionsFor(row.status).map((a) => {
            const Icon = actionIcon[a.to]
            return (
              <Button
                key={a.label}
                variant={a.to === 'aprobado' ? 'secondary' : 'outline'}
                className="py-2.5 text-sm"
                loading={busy && !a.needsReason}
                onClick={() => (a.needsReason ? setPending(a) : void apply(a))}
              >
                <Icon className="size-4" aria-hidden />
                {a.label}
              </Button>
            )
          })}
        </div>
      )}
      {editing ? (
        <UserEditor
          userId={row.id}
          roleCode={row.role_code}
          primaryStore={row.primary_store_id}
          isSelf={isSelf}
          onClose={() => setEditing(false)}
          onSaved={() => void reload()}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-gree-blue active:bg-slate-100"
        >
          <Settings2 className="size-4" aria-hidden />
          Tipo de usuario y tiendas
        </button>
      )}
      <div className="mt-2">
        <ErrorAlert message={error} />
      </div>
    </li>
  )
}
