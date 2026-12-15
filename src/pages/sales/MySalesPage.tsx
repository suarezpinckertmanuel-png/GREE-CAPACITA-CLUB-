import { ArrowLeft, ChevronDown, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Spinner } from '@/components/ui/Spinner'
import { btuFmt } from '@/features/inventory/types'
import { pointsFmt } from '@/features/points/types'
import { SalePhotosViewer } from '@/features/sales/SalePhotosViewer'
import {
  saleBadge,
  saleDateFmt,
  saleStatusHelp,
  saleStatusLabels,
  type Sale,
  type SaleItem,
  type SalePhoto,
} from '@/features/sales/types'
import { useCanRegisterSales } from '@/features/sales/useCanRegisterSales'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

export type SaleWithDetails = Sale & {
  stores: { name: string } | null
  sale_items: (Pick<SaleItem, 'id' | 'serial' | 'btu' | 'voided'> & { products: { name: string } | null })[]
  sale_photos: Pick<SalePhoto, 'id' | 'kind' | 'storage_path'>[]
  /** Puntos acreditados por la venta (solo confirmadas). */
  points?: number
}

export const SALE_SELECT =
  '*, stores(name), sale_items(id, serial, btu, voided, products(name)), sale_photos(id, kind, storage_path)'

async function fetchSalePoints(uid: string): Promise<Record<string, number>> {
  if (!supabase) return {}
  const { data } = await supabase
    .from('points_ledger')
    .select('reference_id, amount')
    .eq('user_id', uid)
    .eq('reference_type', 'sale')
  const out: Record<string, number> = {}
  for (const r of data ?? []) if (r.reference_id) out[r.reference_id] = (out[r.reference_id] ?? 0) + Number(r.amount)
  return out
}

async function fetchMySales(): Promise<SaleWithDetails[] | null> {
  if (!supabase) return null
  const { data: auth } = await supabase.auth.getSession()
  const uid = auth.session?.user.id
  if (!uid) return null
  const { data, error } = await supabase
    .from('sales')
    .select(SALE_SELECT)
    .eq('user_id', uid)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) return null
  const points = await fetchSalePoints(uid)
  return (data as unknown as SaleWithDetails[]).map((s) => ({ ...s, points: points[s.id] }))
}

/** Historial de ventas propias con su estado. */
export function MySalesPage() {
  const [sales, setSales] = useState<SaleWithDetails[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const canRegister = useCanRegisterSales()

  useEffect(() => {
    let active = true
    void fetchMySales().then((result) => {
      if (!active) return
      setLoadError(result === null)
      setSales(result ?? [])
    })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="space-y-5">
      <div>
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
          <ArrowLeft className="size-4" aria-hidden />
          Inicio
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Mis ventas</h1>
      </div>
      {canRegister && (
        <Link
          to="/ventas/nueva"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-orange px-4 py-3.5 text-base font-semibold text-white"
        >
          <Plus className="size-5" aria-hidden />
          Registrar venta
        </Link>
      )}
      {loadError && <ErrorAlert message="No se pudieron cargar tus ventas." />}
      {!sales && !loadError && <Spinner />}
      {sales?.length === 0 && !loadError && (
        <p className="py-8 text-center text-sm text-slate-500">Todavía no registraste ventas.</p>
      )}
      <ul className="space-y-3">
        {sales?.map((s) => (
          <SaleCard key={s.id} sale={s} />
        ))}
      </ul>
    </div>
  )
}

function SaleCard({ sale }: { sale: SaleWithDetails }) {
  const [open, setOpen] = useState(false)
  return (
    <li className="rounded-xl border border-slate-200 p-4">
      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="min-w-0">
          <span className="block font-semibold text-slate-900">
            {sale.units} equipo{sale.units === 1 ? '' : 's'} · {btuFmt.format(sale.total_btu)} BTU
          </span>
          <span className="block text-sm text-slate-600">
            {sale.stores?.name ?? 'Tienda'} · {saleDateFmt.format(new Date(sale.sale_date))}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium', saleBadge[sale.status])}>
            {saleStatusLabels[sale.status]}
          </span>
          <ChevronDown className={cn('size-4 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden />
        </span>
      </button>
      {sale.status === 'confirmado' && sale.points !== undefined && (
        <p className="mt-2 text-sm font-semibold text-emerald-700">+{pointsFmt.format(sale.points)} puntos acreditados</p>
      )}
      {sale.status === 'rechazado' && sale.status_reason && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">Motivo: {sale.status_reason}</p>
      )}
      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">{saleStatusHelp[sale.status]}</p>
          <ul className="space-y-1 text-sm">
            {sale.sale_items.map((i) => (
              <li key={i.id} className="flex justify-between gap-2">
                <span className="font-mono">{i.serial}</span>
                <span className="text-right text-slate-600">{i.products?.name}</span>
              </li>
            ))}
          </ul>
          {(sale.invoice_number || sale.customer_name) && (
            <p className="text-xs text-slate-600">
              {sale.invoice_number && <>Nota/factura {sale.invoice_number}. </>}
              {sale.customer_name && <>Cliente: {sale.customer_name}</>}
            </p>
          )}
          <SalePhotosViewer photos={sale.sale_photos} />
        </div>
      )}
    </li>
  )
}
