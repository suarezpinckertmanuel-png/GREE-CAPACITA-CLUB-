import { useEffect, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import type { Json, Tables } from '@/types/database'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Log = Tables<'audit_logs'>
const PAGE = 50

/** Filtros por grupo de acciones (prefijo de la acción). */
const GROUPS: [string, string][] = [
  ['', 'Todo'],
  ['profile', 'Usuarios'],
  ['sale', 'Ventas'],
  ['points', 'Puntos'],
  ['redemption', 'Canjes'],
  ['retail', 'Retail'],
  ['setting', 'Parámetros'],
  ['inventory', 'Inventario'],
]

const LABELS: Record<string, string> = {
  'profile.registered': 'Usuario registrado',
  'profile.status_changed': 'Cambio de estado de usuario',
  'profile.role_changed': 'Cambio de tipo de usuario',
  'profile.level_changed': 'Cambio de nivel',
  'points.manual_adjustment': 'Ajuste manual de puntos',
  'milestone.delivered': 'Premio de hito entregado',
  'setting.changed': 'Parámetro cambiado',
  'system_settings.update': 'Parámetro actualizado (tabla)',
  'sale.created': 'Venta registrada',
  'inventory.import': 'Importación de inventario',
  'ranking.weeks_closed': 'Semanas de ranking cerradas',
  'redemption.requested': 'Canje solicitado',
  'redemption.cancelled': 'Canje cancelado por el usuario',
  'retail.checkin_created': 'Check-in registrado',
  'retail.demo_created': 'Demo registrada',
  'retail.demo_sale_linked': 'Demo vinculada a venta',
}

const TABLES: Record<string, string> = {
  stores: 'Tienda',
  store_users: 'Vínculo usuario–tienda',
  products: 'Producto',
  inventory_items: 'Número de serie',
  reward_catalog: 'Premio del catálogo',
  milestones: 'Hito de sellos',
  roles: 'Tipo de usuario',
  role_permissions: 'Permiso',
  system_settings: 'Parámetro',
}
const OPS: Record<string, string> = { insert: 'creado', update: 'modificado', delete: 'eliminado' }

function actionLabel(action: string): string {
  if (LABELS[action]) return LABELS[action]
  const [table, op] = action.split('.')
  if (TABLES[table] && OPS[op]) return `${TABLES[table]} ${OPS[op]}`
  if (table === 'sale') return `Venta: ${op}`
  if (table === 'redemption') return `Canje: ${op}`
  if (table === 'retail') return `Retail: ${op.replace(/_/g, ' ')}`
  return action
}

/** Resumen corto del detalle (sin volcar objetos enormes). */
function detailText(d: Json): string {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return ''
  const short = (v: unknown) => {
    const s = v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return s.length > 60 ? s.slice(0, 60) + '…' : s
  }
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  // Cambios en tablas administrativas: mostrar qué campos cambiaron.
  if (isObj(d.old) && isObj(d.new)) {
    const oldRow = d.old
    const newRow = d.new
    return Object.keys(newRow)
      .filter((k) => k !== 'updated_at' && k !== 'updated_by' && JSON.stringify(oldRow[k]) !== JSON.stringify(newRow[k]))
      .map((k) => `${k}: ${short(oldRow[k])} → ${short(newRow[k])}`)
      .join(' · ')
  }
  const row = isObj(d.new) ? d.new : isObj(d.old) ? d.old : null
  if (row) {
    return ['name', 'code', 'serial', 'key', 'reward_name']
      .filter((k) => row[k] !== undefined && row[k] !== null)
      .map((k) => `${k}: ${short(row[k])}`)
      .join(' · ')
  }
  const parts: string[] = []
  for (const [k, v] of Object.entries(d)) {
    if (v === null || v === undefined) continue
    if (k === 'old' || k === 'new') continue
    const val = typeof v === 'object' ? JSON.stringify(v) : String(v)
    parts.push(`${k}: ${val.length > 80 ? val.slice(0, 80) + '…' : val}`)
  }
  return parts.join(' · ')
}

/** Trae una página del registro y los nombres de quienes actuaron. */
async function fetchPage(group: string, offset: number): Promise<{ rows: Log[]; names: Record<string, string> } | null> {
  if (!supabase) return null
  let q = supabase.from('audit_logs').select('*')
  if (group) q = q.like('action', `${group}.%`)
  const { data, error } = await q.order('id', { ascending: false }).range(offset, offset + PAGE - 1)
  if (error) return null
  const ids = [...new Set(data.map((r) => r.actor_id).filter((id): id is string => !!id))]
  if (!ids.length) return { rows: data, names: {} }
  const { data: ps } = await supabase.from('profiles').select('id, full_name').in('id', ids)
  return { rows: data, names: Object.fromEntries((ps ?? []).map((p) => [p.id, p.full_name])) }
}

const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' })

/** Panel Mainter: registro de acciones (quién hizo qué y cuándo). Solo lectura. */
export function AdminAuditLogPage() {
  const [group, setGroup] = useState('')
  const [rows, setRows] = useState<Log[] | null | undefined>(undefined)
  const [names, setNames] = useState<Record<string, string>>({})
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let active = true
    void fetchPage(group, 0).then((r) => {
      if (!active) return
      setRows(r ? r.rows : null)
      if (r) setNames((prev) => ({ ...prev, ...r.names }))
      setMore(!!r && r.rows.length === PAGE)
    })
    return () => {
      active = false
    }
  }, [group])

  async function loadMore() {
    setLoadingMore(true)
    const r = await fetchPage(group, rows?.length ?? 0)
    setLoadingMore(false)
    if (r) {
      setRows((prev) => [...(prev ?? []), ...r.rows])
      setNames((prev) => ({ ...prev, ...r.names }))
      setMore(r.rows.length === PAGE)
    }
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Registro de acciones"
        subtitle="Quién hizo cada acción importante y cuándo. Nadie puede editarlo ni borrarlo."
      />
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="tablist" aria-label="Tipo de acción">
        {GROUPS.map(([key, label]) => (
          <button
            key={key || 'todo'}
            type="button"
            role="tab"
            aria-selected={group === key}
            onClick={() => {
              setRows(undefined)
              setGroup(key)
            }}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-2 text-sm font-medium',
              group === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {rows === undefined && <Spinner />}
      {rows === null && <ErrorAlert message="No se pudo cargar el registro." />}
      {rows && rows.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No hay acciones registradas.</p>}
      {rows && rows.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {rows.map((r) => (
            <li key={r.id} className="space-y-0.5 p-3">
              <p className="text-sm font-semibold text-slate-900">{actionLabel(r.action)}</p>
              <p className="text-xs text-slate-600">
                {dateFmt.format(new Date(r.created_at))} · {r.actor_id ? (names[r.actor_id] ?? 'Usuario') : 'Sistema'}
              </p>
              {detailText(r.details) && <p className="text-xs break-words text-slate-500">{detailText(r.details)}</p>}
            </li>
          ))}
        </ul>
      )}
      {more && (
        <Button variant="outline" loading={loadingMore} onClick={() => void loadMore()}>
          Ver más
        </Button>
      )}
    </div>
  )
}
