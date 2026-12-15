import { Pencil } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import type { Json, Tables } from '@/types/database'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Setting = Tables<'system_settings'>

const GROUP_LABELS: Record<string, string> = {
  points: 'Puntos',
  levels: 'Niveles',
  stamps: 'Sellos',
  volume: 'Bonificación por volumen',
  sales: 'Ventas',
  audit: 'Auditoría',
  inventory: 'Inventario',
  redemptions: 'Canjes',
  rankings: 'Ranking semanal',
  retail: 'Retail',
}

const numFmt = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 6 })
const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' })

type Kind = 'number' | 'boolean' | 'string' | 'json'
function kindOf(v: Json): Kind {
  if (typeof v === 'number') return 'number'
  if (typeof v === 'boolean') return 'boolean'
  if (typeof v === 'string') return 'string'
  return 'json'
}

function displayValue(v: Json): string {
  if (v === null) return 'Sin definir'
  if (typeof v === 'number') return numFmt.format(v)
  if (typeof v === 'boolean') return v ? 'Sí' : 'No'
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return v.map((x) => displayValue(x)).join(', ')
  return Object.entries(v)
    .map(([k, x]) => `${k}: ${x !== null && typeof x === 'object' ? JSON.stringify(x) : displayValue(x ?? null)}`)
    .join(' · ')
}

function tagOf(description: string): { text: string; cls: string } | null {
  if (/^PENDIENTE/i.test(description)) return { text: 'Pendiente de definir', cls: 'bg-amber-100 text-amber-800' }
  if (/TEMPORAL/i.test(description)) return { text: 'Temporal', cls: 'bg-orange-100 text-orange-800' }
  return null
}

const HINT_ERRORS: Record<string, string> = {
  reason_required: 'Escribe el motivo del cambio (mínimo 5 letras).',
  type_mismatch: 'El valor debe ser del mismo tipo que el actual (por ejemplo, un número).',
  not_found: 'Este parámetro ya no existe.',
  no_permission: 'Solo Mainter puede cambiar parámetros.',
}

/** Panel Mainter: parámetros del programa (reglas configurables sin programar). */
export function AdminSettingsPage() {
  const [rows, setRows] = useState<Setting[] | null | undefined>(undefined)
  const [editing, setEditing] = useState<string | null>(null)

  useEffect(() => {
    void supabase
      ?.from('system_settings')
      .select('*')
      .order('key')
      .then(({ data, error }) => setRows(error ? null : data))
  }, [])

  const groups = useMemo(() => {
    const m = new Map<string, Setting[]>()
    for (const r of rows ?? []) {
      const g = r.key.split('.')[0]
      m.set(g, [...(m.get(g) ?? []), r])
    }
    return [...m.entries()]
  }, [rows])

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Parámetros"
        subtitle="Reglas del programa que se pueden ajustar sin programar. Cada cambio pide un motivo y queda registrado."
      />
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
        Cambia un parámetro solo cuando Mainter haya decidido la regla. Los cambios se aplican de inmediato a las nuevas operaciones.
      </p>
      {rows === undefined && <Spinner />}
      {rows === null && <ErrorAlert message="No se pudieron cargar los parámetros." />}
      {groups.map(([g, items]) => (
        <section key={g} className="space-y-2">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{GROUP_LABELS[g] ?? g}</h2>
          <ul className="space-y-2">
            {items.map((s) => (
              <SettingCard
                key={s.key}
                s={s}
                editing={editing === s.key}
                onEdit={() => setEditing(s.key)}
                onClose={() => setEditing(null)}
                onSaved={(n) => {
                  setRows((prev) => prev?.map((r) => (r.key === n.key ? n : r)))
                  setEditing(null)
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function SettingCard({
  s,
  editing,
  onEdit,
  onClose,
  onSaved,
}: {
  s: Setting
  editing: boolean
  onEdit: () => void
  onClose: () => void
  onSaved: (s: Setting) => void
}) {
  const tag = tagOf(s.description)
  return (
    <li className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-slate-800">{s.description}</p>
          <p className="mt-0.5 font-mono text-xs break-all text-slate-400">{s.key}</p>
        </div>
        {tag && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', tag.cls)}>{tag.text}</span>}
      </div>
      {editing ? (
        <SettingEditor s={s} onClose={onClose} onSaved={onSaved} />
      ) : (
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className={cn('min-w-0 font-semibold break-all', s.value === null ? 'text-slate-400' : 'text-slate-900')}>
            {displayValue(s.value)}
          </p>
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-medium text-gree-blue active:bg-slate-100"
            aria-label={`Cambiar ${s.key}`}
          >
            <Pencil className="size-4" aria-hidden />
            Cambiar
          </button>
        </div>
      )}
      {!editing && s.updated_by && (
        <p className="mt-1 text-xs text-slate-400">Último cambio: {dateFmt.format(new Date(s.updated_at))}</p>
      )}
    </li>
  )
}

function SettingEditor({ s, onClose, onSaved }: { s: Setting; onClose: () => void; onSaved: (s: Setting) => void }) {
  const kind = kindOf(s.value)
  const [text, setText] = useState(() =>
    kind === 'number' ? String(s.value).replace('.', ',') : kind === 'string' ? String(s.value) : JSON.stringify(s.value, null, 2),
  )
  const [bool, setBool] = useState(s.value === true)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** Convierte lo escrito al valor JSON; null si no es válido. */
  function parsed(): { ok: true; v: Json } | { ok: false; msg: string } {
    if (kind === 'boolean') return { ok: true, v: bool }
    if (kind === 'string') return text.trim() ? { ok: true, v: text.trim() } : { ok: false, msg: 'Escribe un valor.' }
    if (kind === 'number') {
      const n = Number(text.trim().replace(/\s/g, '').replace(',', '.'))
      return text.trim() && Number.isFinite(n) ? { ok: true, v: n } : { ok: false, msg: 'Escribe un número (por ejemplo 0,25).' }
    }
    try {
      return { ok: true, v: JSON.parse(text) as Json }
    } catch {
      return { ok: false, msg: 'El valor no tiene un formato válido.' }
    }
  }
  const p = parsed()

  async function save() {
    if (!supabase || !p.ok) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('admin_update_setting', { p_key: s.key, p_value: p.v, p_reason: reason.trim() })
    setBusy(false)
    if (err) {
      setError(HINT_ERRORS[err.hint ?? ''] ?? 'No se pudo guardar el cambio. Inténtalo de nuevo.')
      return
    }
    onSaved(data)
  }

  const id = `set-${s.key}`
  return (
    <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
      {kind === 'boolean' ? (
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Nuevo valor</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {[true, false].map((b) => (
              <label key={String(b)} className={cn('flex items-center justify-center gap-2 rounded-xl border p-2.5 text-sm font-medium', bool === b ? 'border-gree-blue bg-white text-gree-blue' : 'border-slate-300 text-slate-700')}>
                <input type="radio" name={id} className="sr-only" checked={bool === b} onChange={() => setBool(b)} />
                {b ? 'Sí' : 'No'}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <div>
          <label className="text-sm font-medium text-slate-700" htmlFor={id}>
            Nuevo valor
          </label>
          {kind === 'json' ? (
            <textarea id={id} rows={4} className={cn(inputClass, 'font-mono text-sm')} value={text} onChange={(e) => setText(e.target.value)} />
          ) : (
            <input id={id} className={inputClass} inputMode={kind === 'number' ? 'decimal' : 'text'} value={text} onChange={(e) => setText(e.target.value)} />
          )}
          {kind === 'json' && (
            <p className="mt-1 text-xs text-slate-500">
              {s.value === null
                ? 'Sin definir: escribe un número, "texto" entre comillas, true/false o un objeto { }. Pide ayuda si tienes dudas.'
                : 'Valor con varias partes: cambia solo los números y mantén comillas, llaves y comas.'}
            </p>
          )}
          {!p.ok && <p className="mt-1 text-xs text-red-600">{p.msg}</p>}
        </div>
      )}
      <div>
        <label className="text-sm font-medium text-slate-700" htmlFor={`${id}-reason`}>
          Motivo del cambio
        </label>
        <input id={`${id}-reason`} className={inputClass} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="py-2.5 text-sm" disabled={busy} onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="secondary" className="py-2.5 text-sm" loading={busy} disabled={!p.ok || reason.trim().length < 5} onClick={() => void save()}>
          Guardar
        </Button>
      </div>
    </div>
  )
}
