import { Check, Search, ShieldAlert, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { useAuth } from '@/features/auth/useAuth'
import { btuFmt } from '@/features/inventory/types'
import { SalePhotosViewer } from '@/features/sales/SalePhotosViewer'
import {
  auditReasonLabels,
  saleBadge,
  saleDateFmt,
  saleStatusLabels,
  type SaleStatus,
} from '@/features/sales/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { SALE_SELECT, type SaleWithDetails } from '@/pages/sales/MySalesPage'

type Row = SaleWithDetails & { profiles: { full_name: string; member_code: string | null } | null }
type Filter = SaleStatus | 'todas'

const FILTERS: Filter[] = ['en_auditoria', 'pendiente', 'confirmado', 'rechazado', 'todas']
const REASON_MIN = 5
const reviewErrors: Record<string, string> = {
  own_sale: 'No puedes revisar tu propia venta: debe hacerlo otro administrador.',
  invalid_transition: 'Esta venta ya fue revisada. Actualiza la página.',
  reason_required: 'Escribe el motivo (mínimo 5 letras).',
  not_admin: 'Solo Mainter puede revisar ventas.',
}

async function fetchSales(): Promise<Row[] | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('sales')
    .select(`${SALE_SELECT}, profiles(full_name, member_code)`)
    .order('created_at', { ascending: false })
    .limit(300)
  return error ? null : (data as unknown as Row[])
}

/** Panel Mainter: revisar ventas (confirmar, rechazar, enviar a auditoría). */
export function AdminSalesPage() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [filter, setFilter] = useState<Filter>('en_auditoria')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    const result = await fetchSales()
    setLoadError(result === null)
    if (result) setRows(result)
  }, [])

  useEffect(() => {
    let active = true
    void fetchSales().then((result) => {
      if (!active) return
      setLoadError(result === null)
      if (result) setRows(result)
    })
    return () => {
      active = false
    }
  }, [])

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { pendiente: 0, en_auditoria: 0, confirmado: 0, rechazado: 0, todas: 0 }
    for (const r of rows ?? []) {
      c[r.status]++
      c.todas++
    }
    return c
  }, [rows])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (rows ?? []).filter(
      (r) =>
        (filter === 'todas' || r.status === filter) &&
        (!q ||
          [r.profiles?.full_name ?? '', r.profiles?.member_code ?? '', r.stores?.name ?? '', r.invoice_number ?? '']
            .concat(r.sale_items.map((i) => i.serial))
            .some((v) => v.toLowerCase().includes(q))),
    )
  }, [rows, filter, query])

  function replace(updated: Row) {
    setRows((prev) => prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null)
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Ventas" subtitle="Revisar, auditar, confirmar o rechazar ventas." />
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
            {f === 'todas' ? 'Todas' : saleStatusLabels[f]} ({counts[f]})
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
          placeholder="Buscar por usuario, código, tienda, serial o factura"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className={cn(inputClass, 'pl-9')}
          aria-label="Buscar ventas"
        />
      </div>
      {loadError && (
        <div className="space-y-3">
          <ErrorAlert message="No se pudieron cargar las ventas." />
          <Button variant="outline" onClick={() => void load()}>
            Reintentar
          </Button>
        </div>
      )}
      {!rows && !loadError && <Spinner />}
      {rows && visible.length === 0 && <p className="py-10 text-center text-sm text-slate-500">No hay ventas en esta lista.</p>}
      <ul className="space-y-3">
        {visible.map((r) => (
          <AdminSaleCard key={r.id} row={r} isOwn={r.user_id === user?.id} onUpdated={replace} />
        ))}
      </ul>
    </div>
  )
}

type Action = 'confirmar' | 'rechazar' | 'auditar'

function AdminSaleCard({ row, isOwn, onUpdated }: { row: Row; isOwn: boolean; onUpdated: (r: Row) => void }) {
  const [showPhotos, setShowPhotos] = useState(false)
  const [pending, setPending] = useState<Action | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const open = row.status === 'pendiente' || row.status === 'en_auditoria'

  async function apply(action: Action) {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('admin_review_sale', {
      p_sale_id: row.id,
      p_action: action,
      p_reason: reason.trim() || undefined,
    })
    setBusy(false)
    if (err || !data) {
      setError(reviewErrors[err?.hint ?? ''] ?? 'No se pudo guardar el cambio.')
      return
    }
    setPending(null)
    setReason('')
    onUpdated({ ...row, ...data })
  }

  return (
    <li className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{row.profiles?.full_name ?? 'Usuario'}</p>
          <p className="text-sm text-slate-600">
            <span className="font-mono">{row.profiles?.member_code}</span> · {row.stores?.name}
          </p>
        </div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', saleBadge[row.status])}>
          {saleStatusLabels[row.status]}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        <dt className="text-slate-400">Fecha de venta</dt>
        <dd>{saleDateFmt.format(new Date(row.sale_date))}</dd>
        <dt className="text-slate-400">Equipos</dt>
        <dd>
          {row.units} · {btuFmt.format(row.total_btu)} BTU
        </dd>
        {row.invoice_number && (
          <>
            <dt className="text-slate-400">Nota/factura</dt>
            <dd>{row.invoice_number}</dd>
          </>
        )}
        {(row.customer_name || row.customer_phone) && (
          <>
            <dt className="text-slate-400">Cliente</dt>
            <dd>{[row.customer_name, row.customer_phone].filter(Boolean).join(' · ')}</dd>
          </>
        )}
        {row.audit_reasons.length > 0 && (
          <>
            <dt className="text-slate-400">Auditoría</dt>
            <dd>{row.audit_reasons.map((r) => auditReasonLabels[r] ?? r).join(', ')}</dd>
          </>
        )}
        {row.status_reason && (
          <>
            <dt className="text-slate-400">Motivo</dt>
            <dd>{row.status_reason}</dd>
          </>
        )}
      </dl>
      <ul className="mt-3 space-y-0.5 rounded-lg bg-slate-50 p-2.5 text-xs">
        {row.sale_items.map((i) => (
          <li key={i.id} className="flex justify-between gap-2">
            <span className="font-mono">{i.serial}</span>
            <span className="truncate text-slate-600">{i.products?.name}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-3 text-sm font-medium text-gree-blue"
        onClick={() => setShowPhotos(!showPhotos)}
      >
        {showPhotos ? 'Ocultar fotos' : `Ver fotos (${row.sale_photos.length})`}
      </button>
      {showPhotos && (
        <div className="mt-2">
          <SalePhotosViewer photos={row.sale_photos} />
        </div>
      )}

      {open && isOwn && <p className="mt-3 text-xs text-slate-500">Es tu propia venta: debe revisarla otro administrador.</p>}
      {open && !isOwn && pending && (
        <div className="mt-4 space-y-3">
          <label htmlFor={`reason-${row.id}`} className="text-sm font-medium text-slate-700">
            {pending === 'rechazar' ? 'Motivo del rechazo · lo verá el usuario' : 'Qué hay que revisar'}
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
      )}
      {open && !isOwn && !pending && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" className="py-2.5 text-sm" loading={busy} onClick={() => void apply('confirmar')}>
            <Check className="size-4" aria-hidden />
            Confirmar venta
          </Button>
          <Button variant="outline" className="py-2.5 text-sm" onClick={() => setPending('rechazar')}>
            <X className="size-4" aria-hidden />
            Rechazar
          </Button>
          {row.status === 'pendiente' && (
            <Button variant="outline" className="col-span-2 py-2.5 text-sm" onClick={() => setPending('auditar')}>
              <ShieldAlert className="size-4" aria-hidden />
              Enviar a auditoría
            </Button>
          )}
        </div>
      )}
      <div className="mt-2">
        <ErrorAlert message={error} />
      </div>
    </li>
  )
}
