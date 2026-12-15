import { ImageOff, ImagePlus, Pencil, Plus, Power } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { LEVELS, levelLabels, pointsFmt, type UserLevel } from '@/features/points/types'
import { REWARD_IMAGES_BUCKET, rewardImageUrl, type Reward } from '@/features/rewards/types'
import { compressImage } from '@/features/sales/photos'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const sortRewards = (list: Reward[]) =>
  [...list].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.sort_order - b.sort_order || Number(a.points_cost) - Number(b.points_cost))

/** "12,5" o "12.5" → 12.5 (null si no es un número válido). */
function parseDecimal(v: string): number | null {
  const t = v.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,4})?$/.test(t)) return null
  return Number(t)
}
function parseIntOrNull(v: string): number | null | 'invalid' {
  if (v.trim() === '') return null
  const n = Number(v.trim())
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : 'invalid'
}
/** Fecha (AAAA-MM-DD) en hora de Bolivia (UTC-4) al inicio o final del día. */
const toTs = (d: string, end: boolean) => (d ? `${d}T${end ? '23:59:59' : '00:00:00'}-04:00` : null)
const toDateInput = (ts: string | null) =>
  ts ? new Date(new Date(ts).getTime() - 4 * 3600_000).toISOString().slice(0, 10) : ''

/** Panel Mainter: catálogo de premios (se desactivan, no se borran). */
export function AdminRewardsPage() {
  const [items, setItems] = useState<Reward[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState<Reward | 'new' | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('reward_catalog')
      .select('*')
      .then(({ data, error }) => {
        if (!active) return
        setLoadError(!!error)
        setItems(sortRewards(data ?? []))
      })
    return () => {
      active = false
    }
  }, [])

  function saved(r: Reward) {
    setItems((prev) => sortRewards([...(prev ?? []).filter((x) => x.id !== r.id), r]))
    setEditing(null)
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Catálogo de premios"
        subtitle="Premios que los participantes canjean con puntos (1 punto = USD 1 de valor de catálogo)."
      />
      {editing ? (
        <RewardForm item={editing === 'new' ? null : editing} onSaved={saved} onCancel={() => setEditing(null)} />
      ) : (
        <Button variant="secondary" onClick={() => setEditing('new')}>
          <Plus className="size-5" aria-hidden />
          Nuevo premio
        </Button>
      )}
      {loadError && <ErrorAlert message="No se pudo cargar el catálogo." />}
      {!items && !loadError && <Spinner />}
      {items?.length === 0 && (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          Todavía no hay premios. Crea el primero con “Nuevo premio”.
        </p>
      )}
      <ul className="space-y-3">
        {items?.map((r) => (
          <RewardCard key={r.id} item={r} onEdit={() => setEditing(r)} onUpdated={saved} />
        ))}
      </ul>
    </div>
  )
}

function RewardCard({ item, onEdit, onUpdated }: { item: Reward; onEdit: () => void; onUpdated: (r: Reward) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const img = rewardImageUrl(item.image_path)
  async function toggle() {
    if (!supabase) return
    setBusy(true)
    const { data, error: err } = await supabase
      .from('reward_catalog')
      .update({ is_active: !item.is_active })
      .eq('id', item.id)
      .select('*')
      .single()
    setBusy(false)
    if (err) setError('No se pudo guardar.')
    else onUpdated(data)
  }
  const rules = [
    item.stock === null ? 'Stock sin límite' : `Stock: ${item.stock}`,
    item.max_per_user && `Máx. ${item.max_per_user} por persona`,
    item.min_level && `Nivel ${levelLabels[item.min_level]} o más`,
    item.available_from && `Desde ${toDateInput(item.available_from)}`,
    item.available_until && `Hasta ${toDateInput(item.available_until)}`,
  ].filter(Boolean)
  return (
    <li className={cn('rounded-xl border border-slate-200 p-4', !item.is_active && 'bg-slate-50')}>
      <div className="flex items-start gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
          {img ? <img src={img} alt="" className="size-full object-contain" /> : <ImageOff className="size-6 text-slate-300" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{item.name}</p>
          {item.category && <p className="text-xs text-slate-500">{item.category}</p>}
          <p className="font-bold text-gree-blue tabular-nums">{pointsFmt.format(Number(item.points_cost))} pts</p>
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
            item.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700',
          )}
        >
          {item.is_active ? 'Activo' : 'Inactivo'}
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-600">{rules.join(' · ')}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" className="py-2.5 text-sm" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden />
          Editar
        </Button>
        <Button variant="outline" className="py-2.5 text-sm" loading={busy} onClick={() => void toggle()}>
          <Power className="size-4" aria-hidden />
          {item.is_active ? 'Desactivar' : 'Activar'}
        </Button>
      </div>
      <div className="mt-2">
        <ErrorAlert message={error} />
      </div>
    </li>
  )
}

function RewardForm({ item, onSaved, onCancel }: { item: Reward | null; onSaved: (r: Reward) => void; onCancel: () => void }) {
  const [name, setName] = useState(item?.name ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [desc, setDesc] = useState(item?.description ?? '')
  const [cost, setCost] = useState(item ? pointsFmt.format(Number(item.points_cost)).replace(/\./g, '') : '')
  const [stock, setStock] = useState(item?.stock === null || !item ? '' : String(item.stock))
  const [maxPer, setMaxPer] = useState(item?.max_per_user ? String(item.max_per_user) : '')
  const [minLevel, setMinLevel] = useState<UserLevel | ''>(item?.min_level ?? '')
  const [from, setFrom] = useState(toDateInput(item?.available_from ?? null))
  const [until, setUntil] = useState(toDateInput(item?.available_until ?? null))
  const [imagePath, setImagePath] = useState(item?.image_path ?? null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const costN = parseDecimal(cost)
  const stockN = parseIntOrNull(stock)
  const maxN = parseIntOrNull(maxPer)
  const datesOk = !from || !until || until >= from
  const valid =
    name.trim().length >= 2 &&
    costN !== null &&
    costN > 0 &&
    stockN !== 'invalid' &&
    maxN !== 'invalid' &&
    maxN !== 0 &&
    datesOk &&
    (category.trim() === '' || category.trim().length >= 2)

  async function upload(file: File | undefined) {
    if (!file || !supabase) return
    setUploading(true)
    setError(null)
    try {
      const blob = await compressImage(file)
      const path = `${crypto.randomUUID()}.jpg`
      const { error: err } = await supabase.storage
        .from(REWARD_IMAGES_BUCKET)
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
      if (err) throw err
      setImagePath(path)
    } catch {
      setError('No se pudo subir la imagen. Usa una foto JPG o PNG.')
    }
    setUploading(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !valid) return
    setBusy(true)
    setError(null)
    const values = {
      name: name.trim(),
      category: category.trim() || null,
      description: desc.trim() || null,
      points_cost: costN,
      stock: stockN,
      max_per_user: maxN,
      min_level: minLevel || null,
      available_from: toTs(from, false),
      available_until: toTs(until, true),
      image_path: imagePath,
    }
    const q = item ? supabase.from('reward_catalog').update(values).eq('id', item.id) : supabase.from('reward_catalog').insert(values)
    const { data, error: err } = await q.select('*').single()
    setBusy(false)
    if (err) {
      setError('No se pudo guardar el premio. Revisa los datos.')
      return
    }
    onSaved(data)
  }

  const img = rewardImageUrl(imagePath)
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <p className="font-semibold">{item ? 'Editar premio' : 'Nuevo premio'}</p>
      <Field id="rw-name" label="Nombre del premio">
        <input id="rw-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="rw-cost" label="Puntos necesarios" help="Se aceptan decimales, por ejemplo 12,5.">
        <input id="rw-cost" className={inputClass} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
      </Field>
      <Field id="rw-category" label="Categoría (opcional)" help="Por ejemplo: Herramientas, Ropa, Electrodomésticos.">
        <input id="rw-category" className={inputClass} maxLength={60} value={category} onChange={(e) => setCategory(e.target.value)} />
      </Field>
      <Field id="rw-desc" label="Descripción (opcional)">
        <textarea id="rw-desc" className={inputClass} rows={3} maxLength={600} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </Field>

      <div>
        <p className="text-sm font-medium text-slate-700">Imagen (opcional)</p>
        <div className="mt-1.5 flex items-center gap-3">
          <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100">
            {img ? <img src={img} alt="Imagen del premio" className="size-full object-contain" /> : <ImageOff className="size-6 text-slate-300" aria-hidden />}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700">
            <ImagePlus className="size-4" aria-hidden />
            {uploading ? 'Subiendo…' : img ? 'Cambiar imagen' : 'Subir imagen'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              aria-label="Imagen del premio"
              disabled={uploading}
              onChange={(e) => void upload(e.target.files?.[0])}
            />
          </label>
        </div>
      </div>

      <p className="pt-1 text-sm font-semibold text-slate-800">Reglas de disponibilidad</p>
      <div className="grid grid-cols-2 gap-3">
        <Field id="rw-stock" label="Stock" help="Vacío = sin límite" error={stockN === 'invalid' ? 'Número entero' : null}>
          <input id="rw-stock" className={inputClass} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
        </Field>
        <Field id="rw-max" label="Máx. por persona" help="Vacío = sin límite" error={maxN === 'invalid' || maxN === 0 ? 'Entero mayor a 0' : null}>
          <input id="rw-max" className={inputClass} inputMode="numeric" value={maxPer} onChange={(e) => setMaxPer(e.target.value)} />
        </Field>
      </div>
      <Field id="rw-level" label="Nivel mínimo">
        <select id="rw-level" className={inputClass} value={minLevel} onChange={(e) => setMinLevel(e.target.value as UserLevel | '')}>
          <option value="">Cualquier nivel</option>
          {LEVELS.filter((l) => l !== 'registrado').map((l) => (
            <option key={l} value={l}>
              {levelLabels[l]} o superior
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field id="rw-from" label="Disponible desde">
          <input id="rw-from" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field id="rw-until" label="Disponible hasta" error={datesOk ? null : 'Debe ser después de “desde”'}>
          <input id="rw-until" type="date" className={inputClass} value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
      </div>

      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" variant="secondary" loading={busy} disabled={!valid || uploading}>
          Guardar
        </Button>
      </div>
    </form>
  )
}
