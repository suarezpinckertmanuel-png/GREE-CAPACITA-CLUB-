import { Download, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import {
  csvDateTime,
  downloadText,
  fetchAllPages,
  shiftDate,
  startOfDayLaPaz,
  toCsv,
  todayLaPaz,
  type CsvColumn,
} from '@/features/admin/csv'
import { supabase } from '@/lib/supabase'

/* eslint-disable @typescript-eslint/no-explicit-any -- filas de exportación con relaciones */
type AnyRow = Record<string, any>
type Range = { from: string | null; to: string | null }

type Dataset = {
  key: string
  title: string
  text: string
  /** Trae las filas del período (por fecha de creación). */
  load: (r: Range) => Promise<AnyRow[]>
  columns: CsvColumn<AnyRow>[]
}

/** Consulta paginada con filtro de fechas sobre created_at. */
function query(table: string, select: string, r: Range): Promise<AnyRow[]> {
  return fetchAllPages<AnyRow>((a, b) => {
    let q = (supabase as any).from(table).select(select)
    if (r.from) q = q.gte('created_at', startOfDayLaPaz(r.from))
    if (r.to) q = q.lt('created_at', startOfDayLaPaz(shiftDate(r.to, 1)))
    return q.order('created_at', { ascending: true }).range(a, b)
  })
}

const person: CsvColumn<AnyRow>[] = [
  { header: 'Participante', value: (r) => r.profiles?.full_name },
  { header: 'Código', value: (r) => r.profiles?.member_code },
]

const DATASETS: Dataset[] = [
  {
    key: 'usuarios',
    title: 'Usuarios',
    text: 'Datos de perfil, estado, tipo, tienda y saldos.',
    load: (r) => query('profiles', '*, roles(name), stores!primary_store_id(name), user_balances(points, stamps)', r),
    columns: [
      { header: 'Nombre', value: (r) => r.full_name },
      { header: 'CI', value: (r) => r.ci },
      { header: 'Celular (con código de país)', value: (r) => String(r.phone ?? '').replace(/^\+/, '') },
      { header: 'Ciudad', value: (r) => r.city },
      { header: 'Tipo', value: (r) => r.roles?.name ?? r.role_code },
      { header: 'Tienda principal', value: (r) => r.stores?.name },
      { header: 'Estado', value: (r) => r.status },
      { header: 'Motivo', value: (r) => r.status_reason },
      { header: 'Código', value: (r) => r.member_code },
      { header: 'Nivel', value: (r) => r.level },
      { header: 'Puntos', value: (r) => (r.user_balances ? Number(r.user_balances.points) : 0) },
      { header: 'Sellos', value: (r) => r.user_balances?.stamps ?? 0 },
      { header: 'Registro', value: (r) => csvDateTime(r.created_at) },
      { header: 'Aprobado', value: (r) => csvDateTime(r.approved_at) },
    ],
  },
  {
    key: 'ventas',
    title: 'Ventas',
    text: 'Ventas con tienda, participante, estado y números de serie.',
    load: (r) => query('sales', '*, stores(code, name), profiles(full_name, member_code), sale_items(serial, btu, voided)', r),
    columns: [
      { header: 'Registrada', value: (r) => csvDateTime(r.created_at) },
      { header: 'Fecha de venta', value: (r) => r.sale_date },
      ...person,
      { header: 'Tienda', value: (r) => r.stores?.name },
      { header: 'Código tienda', value: (r) => r.stores?.code },
      { header: 'Equipos', value: (r) => r.units },
      { header: 'BTU total', value: (r) => r.total_btu },
      { header: 'Factura', value: (r) => r.invoice_number },
      { header: 'Cliente', value: (r) => r.customer_name },
      { header: 'Estado', value: (r) => r.status },
      { header: 'Motivo', value: (r) => r.status_reason },
      { header: 'Motivos de auditoría', value: (r) => (r.audit_reasons ?? []).join(' | ') },
      { header: 'Revisada', value: (r) => csvDateTime(r.reviewed_at) },
      {
        header: 'Números de serie',
        value: (r) => (r.sale_items ?? []).map((i: AnyRow) => i.serial + (i.voided ? ' (anulado)' : '')).join(' | '),
      },
    ],
  },
  {
    key: 'puntos',
    title: 'Movimientos de puntos',
    text: 'Cada suma o resta de puntos con su saldo resultante.',
    load: (r) => query('points_ledger', '*, profiles(full_name, member_code)', r),
    columns: [
      { header: 'Fecha', value: (r) => csvDateTime(r.created_at) },
      ...person,
      { header: 'Tipo', value: (r) => r.type },
      { header: 'Cantidad', value: (r) => Number(r.amount) },
      { header: 'Saldo después', value: (r) => Number(r.balance_after) },
      { header: 'Descripción', value: (r) => r.description },
      { header: 'Referencia', value: (r) => r.reference_id },
    ],
  },
  {
    key: 'sellos',
    title: 'Movimientos de sellos',
    text: 'Cada sello entregado o descontado.',
    load: (r) => query('stamp_ledger', '*, profiles(full_name, member_code)', r),
    columns: [
      { header: 'Fecha', value: (r) => csvDateTime(r.created_at) },
      ...person,
      { header: 'Tipo', value: (r) => r.type },
      { header: 'Cantidad', value: (r) => r.amount },
      { header: 'Saldo después', value: (r) => r.balance_after },
      { header: 'Descripción', value: (r) => r.description },
    ],
  },
  {
    key: 'canjes',
    title: 'Canjes',
    text: 'Premios solicitados, puntos usados y estado.',
    load: (r) => query('redemptions', '*, profiles(full_name, member_code)', r),
    columns: [
      { header: 'Solicitado', value: (r) => csvDateTime(r.created_at) },
      ...person,
      { header: 'Premio', value: (r) => r.reward_name },
      { header: 'Cantidad', value: (r) => r.quantity },
      { header: 'Puntos', value: (r) => Number(r.points_total) },
      { header: 'Estado', value: (r) => r.status },
      { header: 'Motivo', value: (r) => r.status_reason },
      { header: 'Entregado', value: (r) => csvDateTime(r.delivered_at) },
    ],
  },
  {
    key: 'inventario',
    title: 'Inventario',
    text: 'Números de serie con producto, tienda y estado.',
    load: (r) => query('inventory_items', 'serial, status, notes, created_at, products(code, name, btu), stores(code, name)', r),
    columns: [
      { header: 'Número de serie', value: (r) => r.serial },
      { header: 'Producto', value: (r) => r.products?.name },
      { header: 'Código producto', value: (r) => r.products?.code },
      { header: 'BTU', value: (r) => r.products?.btu },
      { header: 'Tienda', value: (r) => r.stores?.name },
      { header: 'Código tienda', value: (r) => r.stores?.code },
      { header: 'Estado', value: (r) => r.status },
      { header: 'Nota', value: (r) => r.notes },
      { header: 'Cargado', value: (r) => csvDateTime(r.created_at) },
    ],
  },
  {
    key: 'retail',
    title: 'Retail: check-ins y demos',
    text: 'Actividad Retail con estado y motivo.',
    load: async (r) => {
      const [c, d] = await Promise.all([
        query('retail_checkins', '*, profiles(full_name, member_code), stores(name)', r),
        query('retail_demos', '*, profiles(full_name, member_code), stores(name)', r),
      ])
      return [...c.map((x): AnyRow => ({ ...x, kind: 'Check-in' })), ...d.map((x): AnyRow => ({ ...x, kind: 'Demo' }))].sort((a, b) =>
        a.created_at < b.created_at ? -1 : 1,
      )
    },
    columns: [
      { header: 'Fecha', value: (r) => csvDateTime(r.created_at) },
      { header: 'Tipo', value: (r) => r.kind },
      ...person,
      { header: 'Tienda', value: (r) => r.stores?.name },
      { header: 'Fecha de la demo', value: (r) => r.demo_date },
      { header: 'Cliente', value: (r) => r.customer_name },
      { header: 'Estado', value: (r) => r.status },
      { header: 'Motivo', value: (r) => r.status_reason },
      { header: 'Con venta', value: (r) => (r.kind === 'Demo' ? !!r.sale_id : null) },
    ],
  },
  {
    key: 'registro',
    title: 'Registro de acciones',
    text: 'Quién hizo cada acción administrativa y cuándo.',
    load: async (r) => {
      const rows = await query('audit_logs', '*', r)
      const ids = [...new Set(rows.map((x) => x.actor_id).filter(Boolean))]
      const names = new Map<string, string>()
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase!.from('profiles').select('id, full_name').in('id', ids.slice(i, i + 200))
        for (const p of data ?? []) names.set(p.id, p.full_name)
      }
      return rows.map((x) => ({ ...x, actor: x.actor_id ? (names.get(x.actor_id) ?? x.actor_id) : 'Sistema' }))
    },
    columns: [
      { header: 'Fecha', value: (r) => csvDateTime(r.created_at) },
      { header: 'Quién', value: (r) => r.actor },
      { header: 'Acción', value: (r) => r.action },
      { header: 'Tabla', value: (r) => r.entity },
      { header: 'Registro', value: (r) => r.entity_id },
      { header: 'Detalle', value: (r) => JSON.stringify(r.details) },
    ],
  },
]

/** Panel Mainter: exportar información a CSV / Excel. */
export function AdminExportPage() {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState(todayLaPaz())
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const invalid = !!from && !!to && from > to

  async function run(ds: Dataset, excel: boolean) {
    if (!supabase || invalid) return
    setBusy(ds.key + (excel ? ':x' : ':c'))
    setError(null)
    setDone(null)
    try {
      const rows = await ds.load({ from: from || null, to: to || null })
      const name = `gree-capacita-${ds.key}-${todayLaPaz()}${excel ? '-excel' : ''}.csv`
      downloadText(name, toCsv(rows, ds.columns, excel))
      setDone(`${ds.title}: ${rows.length} fila${rows.length === 1 ? '' : 's'} descargada${rows.length === 1 ? '' : 's'}.`)
    } catch {
      setError('No se pudo exportar. Revisa tu conexión e inténtalo de nuevo.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Exportar información"
        subtitle="Descarga los datos para abrirlos en Excel u otro programa. Contienen datos personales: guárdalos con cuidado."
      />
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-slate-700">
          Desde (opcional)
          <input type="date" className={inputClass} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm font-medium text-slate-700">
          Hasta
          <input type="date" className={inputClass} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
        <p className="col-span-2 text-xs text-slate-500">
          {invalid
            ? 'La fecha "desde" debe ser anterior a "hasta".'
            : 'Filtra por fecha de registro. Deja "desde" vacío para exportar todo.'}
        </p>
      </div>

      {done && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{done}</p>}
      <ErrorAlert message={error} />

      <ul className="space-y-3">
        {DATASETS.map((ds) => (
          <li key={ds.key} className="rounded-xl border border-slate-200 p-4">
            <p className="font-semibold">{ds.title}</p>
            <p className="text-sm text-slate-600">{ds.text}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                className="py-2.5 text-sm"
                aria-label={`${ds.title}: descargar para Excel`}
                loading={busy === ds.key + ':x'}
                disabled={!!busy || invalid}
                onClick={() => void run(ds, true)}
              >
                <FileSpreadsheet className="size-4" aria-hidden />
                Excel
              </Button>
              <Button
                variant="outline"
                className="py-2.5 text-sm"
                aria-label={`${ds.title}: descargar CSV`}
                loading={busy === ds.key + ':c'}
                disabled={!!busy || invalid}
                onClick={() => void run(ds, false)}
              >
                <Download className="size-4" aria-hidden />
                CSV
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">
        "Excel" descarga un archivo separado por punto y coma, con coma decimal, que Excel abre directamente con tildes y ñ.
        "CSV" usa coma como separador y punto decimal, para otros sistemas.
      </p>
    </div>
  )
}
