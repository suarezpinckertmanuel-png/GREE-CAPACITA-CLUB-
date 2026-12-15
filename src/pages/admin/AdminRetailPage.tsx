import { Check, Link2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { ledgerDateFmt } from '@/features/points/types'
import { RetailPhoto, RetailRankingList } from '@/features/retail/RetailBits'
import {
  retailStatusBadge,
  retailStatusLabels,
  type RetailCheckin,
  type RetailDemo,
  type RetailRankingRow,
  type RetailStatus,
} from '@/features/retail/types'
import { saleDateFmt } from '@/features/sales/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Joined = { profiles: { full_name: string; member_code: string | null } | null; stores: { name: string } | null }
type CheckinRow = RetailCheckin & Joined & { kind: 'checkin' }
type DemoRow = RetailDemo & Joined & { kind: 'demo' }
type Row = CheckinRow | DemoRow
type Tab = 'checkins' | 'demos' | 'tiendas'

const errors: Record<string, string> = {
  own_record: 'No puedes revisar tu propio registro.',
  invalid_transition: 'Ya fue revisado. Actualiza la página.',
  reason_required: 'Escribe el motivo (mínimo 5 letras).',
  sale_already_used: 'Esa venta ya está vinculada a otra demo.',
  other_store: 'La venta es de otra tienda.',
  sale_not_confirmed: 'La venta no está confirmada.',
  already_linked: 'La demo ya tiene una venta vinculada.',
}
const SELECT = '*, profiles(full_name, member_code), stores(name)'

async function fetchRows(): Promise<{ checkins: CheckinRow[]; demos: DemoRow[] } | null> {
  if (!supabase) return null
  const [c, d] = await Promise.all([
    supabase.from('retail_checkins').select(SELECT).order('created_at', { ascending: false }).limit(300),
    supabase.from('retail_demos').select(SELECT).order('created_at', { ascending: false }).limit(300),
  ])
  if (c.error || d.error) return null
  return {
    checkins: (c.data as unknown as CheckinRow[]).map((x) => ({ ...x, kind: 'checkin' as const })),
    demos: (d.data as unknown as DemoRow[]).map((x) => ({ ...x, kind: 'demo' as const })),
  }
}

/** Panel Mainter: revisar check-ins y demos Retail, y ver el ranking de tiendas. */
export function AdminRetailPage() {
  const [tab, setTab] = useState<Tab>('checkins')
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchRows>> | undefined>(undefined)
  const [onlyPending, setOnlyPending] = useState(true)

  const load = useCallback(async () => setData(await fetchRows()), [])
  useEffect(() => {
    let active = true
    void fetchRows().then((d) => {
      if (active) setData(d)
    })
    return () => {
      active = false
    }
  }, [])

  const pending = useMemo(
    () => ({
      checkins: data?.checkins.filter((x) => x.status === 'pendiente').length ?? 0,
      demos: data?.demos.filter((x) => x.status === 'pendiente').length ?? 0,
    }),
    [data],
  )
  const list: Row[] = data ? (tab === 'checkins' ? data.checkins : tab === 'demos' ? data.demos : []) : []
  const visible = list.filter(
    (r) => !onlyPending || r.status === 'pendiente' || (r.kind === 'demo' && r.status === 'confirmado' && !r.sale_id),
  )

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Retail" subtitle="Check-ins de exhibición, demos y ranking de tiendas." />
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {(
          [
            ['checkins', `Check-ins (${pending.checkins})`],
            ['demos', `Demos (${pending.demos})`],
            ['tiendas', 'Tiendas'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'rounded-xl px-2 py-2.5 text-xs font-semibold',
              tab === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'tiendas' ? (
        <StoresTab />
      ) : data === undefined ? (
        <Spinner />
      ) : data === null ? (
        <ErrorAlert message="No se pudo cargar la información Retail." />
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} className="size-4" />
            Solo pendientes de revisar
          </label>
          {visible.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No hay registros aquí.</p>
          ) : (
            <ul className="space-y-3">
              {visible.map((r) => (
                <ReviewCard key={r.id} row={r} onChanged={() => void load()} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

function ReviewCard({ row, onChanged }: { row: Row; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function review(action: 'confirmar' | 'rechazar') {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('admin_review_retail', {
      p_kind: row.kind,
      p_id: row.id,
      p_action: action,
      p_reason: reason.trim() || undefined,
    })
    setBusy(false)
    if (err) setError(errors[err.hint ?? ''] ?? 'No se pudo guardar.')
    else onChanged()
  }

  return (
    <li className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {row.kind === 'checkin' ? 'Check-in de exhibición' : `Demo${row.customer_name ? ` · ${row.customer_name}` : ''}`}
          </p>
          <p className="text-sm text-slate-700">
            {row.profiles?.full_name} <span className="font-mono text-xs text-gree-blue">{row.profiles?.member_code}</span>
          </p>
          <p className="text-xs text-slate-500">
            {row.stores?.name} ·{' '}
            {row.kind === 'demo' ? `demo del ${saleDateFmt.format(new Date(row.demo_date))}` : ledgerDateFmt.format(new Date(row.created_at))}
          </p>
        </div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', retailStatusBadge[row.status as RetailStatus])}>
          {retailStatusLabels[row.status as RetailStatus]}
        </span>
      </div>
      {row.notes && <p className="rounded-lg bg-slate-50 p-2 text-sm">{row.notes}</p>}
      <RetailPhoto path={row.photo_path} />
      {row.status_reason && <p className="text-xs text-slate-600">Motivo: {row.status_reason}</p>}

      {row.status === 'pendiente' &&
        (rejecting ? (
          <div className="space-y-2 rounded-lg bg-red-50 p-3">
            <label className="block text-sm font-medium" htmlFor={`rr-${row.id}`}>
              Motivo del rechazo
            </label>
            <input id={`rr-${row.id}`} className={cn(inputClass, 'mt-0 py-2.5 text-sm')} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="py-2 text-sm" disabled={busy} onClick={() => setRejecting(false)}>
                Volver
              </Button>
              <Button variant="danger" className="py-2 text-sm" loading={busy} disabled={reason.trim().length < 5} onClick={() => void review('rechazar')}>
                Confirmar rechazo
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" className="py-2.5 text-sm" loading={busy} onClick={() => void review('confirmar')}>
              <Check className="size-4" aria-hidden />
              Confirmar (+{row.kind === 'checkin' ? 2 : 3} pts)
            </Button>
            <Button variant="outline" className="py-2.5 text-sm" disabled={busy} onClick={() => setRejecting(true)}>
              <X className="size-4" aria-hidden />
              Rechazar
            </Button>
          </div>
        ))}

      {row.kind === 'demo' && row.status === 'confirmado' && (row.sale_id ? (
        <p className="text-xs font-medium text-emerald-700">Terminó en venta confirmada (+2 pts acreditados).</p>
      ) : (
        <LinkSale demo={row} onLinked={onChanged} />
      ))}
      <ErrorAlert message={error} />
    </li>
  )
}

type SaleOption = { id: string; sale_date: string; units: number; invoice_number: string | null; profiles: { full_name: string } | null }

function LinkSale({ demo, onLinked }: { demo: DemoRow; onLinked: () => void }) {
  const [open, setOpen] = useState(false)
  const [sales, setSales] = useState<SaleOption[] | null | undefined>(undefined)
  const [choice, setChoice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !supabase) return
    const sb = supabase
    let active = true
    void Promise.all([
      sb
        .from('sales')
        .select('id, sale_date, units, invoice_number, profiles(full_name)')
        .eq('store_id', demo.store_id)
        .eq('status', 'confirmado')
        .gte('sale_date', demo.demo_date)
        .order('sale_date', { ascending: false })
        .limit(50),
      sb.from('retail_demos').select('sale_id').not('sale_id', 'is', null),
    ]).then(([s, d]) => {
      if (!active) return
      if (s.error || d.error) return setSales(null)
      const used = new Set(d.data.map((x) => x.sale_id))
      setSales((s.data as unknown as SaleOption[]).filter((x) => !used.has(x.id)))
    })
    return () => {
      active = false
    }
  }, [open, demo.store_id, demo.demo_date])

  async function link() {
    if (!supabase || !choice) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('admin_link_demo_sale', { p_demo_id: demo.id, p_sale_id: choice })
    setBusy(false)
    if (err) setError(errors[err.hint ?? ''] ?? 'No se pudo vincular.')
    else onLinked()
  }

  if (!open)
    return (
      <Button variant="outline" className="py-2.5 text-sm" onClick={() => setOpen(true)}>
        <Link2 className="size-4" aria-hidden />
        ¿Terminó en venta? Vincular venta confirmada
      </Button>
    )
  return (
    <div className="space-y-2 rounded-lg bg-slate-50 p-3">
      {sales === undefined ? (
        <Spinner />
      ) : sales === null ? (
        <ErrorAlert message="No se pudieron cargar las ventas." />
      ) : sales.length === 0 ? (
        <p className="text-sm text-slate-600">No hay ventas confirmadas de esta tienda desde la fecha de la demo.</p>
      ) : (
        <>
          <label className="block text-sm font-medium" htmlFor={`sale-${demo.id}`}>
            Venta confirmada de la tienda
          </label>
          <select id={`sale-${demo.id}`} className={cn(inputClass, 'mt-0 py-2.5 text-sm')} value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Elegir venta…</option>
            {sales.map((s) => (
              <option key={s.id} value={s.id}>
                {saleDateFmt.format(new Date(s.sale_date))} · {s.units} equipo{s.units === 1 ? '' : 's'} · {s.profiles?.full_name ?? ''}
                {s.invoice_number ? ` · ${s.invoice_number}` : ''}
              </option>
            ))}
          </select>
          <Button variant="secondary" className="py-2.5 text-sm" loading={busy} disabled={!choice} onClick={() => void link()}>
            Vincular (+2 pts)
          </Button>
        </>
      )}
      <ErrorAlert message={error} />
    </div>
  )
}

function StoresTab() {
  const [rows, setRows] = useState<RetailRankingRow[] | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('retail_ranking').then(({ data, error }) => {
      if (active) setRows(error ? null : data)
    })
    return () => {
      active = false
    }
  }, [])
  if (rows === undefined) return <Spinner />
  if (rows === null) return <ErrorAlert message="No se pudo cargar el ranking." />
  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        Fórmula PROVISIONAL (pendiente de confirmar): % = equipos con venta confirmada ÷ equipos cargados a la tienda en los
        últimos 90 días. Nivel por equipos cargados en 90 días: Bronze 10+, Silver 30+, Gold 60+.
      </p>
      <RetailRankingList rows={rows} />
    </div>
  )
}
