import { Ban, Plus, RotateCcw, Search } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import {
  btuFmt,
  importErrorsByHint,
  inventoryBadge,
  inventoryStatusLabels,
  normalizeSerial,
  SERIAL_PATTERN,
  type ImportResult,
  type InventoryItem,
  type InventoryStatus,
  type Product,
  type Store,
} from './types'

type Item = InventoryItem & {
  products: { code: string; name: string; btu: number } | null
  stores: { code: string; name: string } | null
}
type Filters = { query: string; storeId: string; status: InventoryStatus | '' }

const PAGE = 50
const SELECT = '*, products(code, name, btu), stores(code, name)'
const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium' })

async function fetchItems(f: Filters, offset: number): Promise<Item[] | null> {
  if (!supabase) return null
  let q = supabase.from('inventory_items').select(SELECT).order('created_at', { ascending: false })
  const serial = normalizeSerial(f.query).replace(/[%_\\]/g, (c) => `\\${c}`)
  if (serial) q = q.ilike('serial', `%${serial}%`)
  if (f.storeId) q = q.eq('store_id', f.storeId)
  if (f.status) q = q.eq('status', f.status)
  const { data, error } = await q.range(offset, offset + PAGE - 1)
  return error ? null : data
}

/** Números de serie: buscar, filtrar, alta individual y bloqueo. */
export function SerialsPanel({ products, stores }: { products: Product[]; stores: Store[] }) {
  const [filters, setFilters] = useState<Filters>({ query: '', storeId: '', status: '' })
  const [items, setItems] = useState<Item[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [adding, setAdding] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      void fetchItems(filters, 0).then((result) => {
        if (!active) return
        setLoadError(result === null)
        setItems(result ?? [])
        setHasMore((result?.length ?? 0) === PAGE)
      })
    }, 250)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [filters, reloadKey])

  async function loadMore() {
    const result = await fetchItems(filters, items?.length ?? 0)
    if (!result) {
      setLoadError(true)
      return
    }
    setItems((prev) => [...(prev ?? []), ...result])
    setHasMore(result.length === PAGE)
  }

  function replace(updated: Item) {
    setItems((prev) => prev?.map((i) => (i.id === updated.id ? updated : i)) ?? null)
  }

  return (
    <div className="space-y-4">
      {adding ? (
        <AddSerialForm
          products={products.filter((p) => p.is_active)}
          stores={stores.filter((s) => s.is_active)}
          onDone={() => {
            setAdding(false)
            setReloadKey((k) => k + 1)
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <Button variant="secondary" onClick={() => setAdding(true)}>
          <Plus className="size-5" aria-hidden />
          Agregar un número de serie
        </Button>
      )}

      <div className="space-y-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 mt-0.75 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <input
            type="search"
            placeholder="Buscar número de serie"
            value={filters.query}
            onChange={(e) => setFilters({ ...filters, query: e.target.value })}
            className={cn(inputClass, 'pl-9 font-mono uppercase')}
            aria-label="Buscar número de serie"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Filtrar por tienda"
            className={cn(inputClass, 'mt-0 text-sm')}
            value={filters.storeId}
            onChange={(e) => setFilters({ ...filters, storeId: e.target.value })}
          >
            <option value="">Todas las tiendas</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filtrar por estado"
            className={cn(inputClass, 'mt-0 text-sm')}
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value as Filters['status'] })}
          >
            <option value="">Todos los estados</option>
            {(Object.keys(inventoryStatusLabels) as InventoryStatus[]).map((s) => (
              <option key={s} value={s}>
                {inventoryStatusLabels[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loadError && (
        <div className="space-y-3">
          <ErrorAlert message="No se pudo cargar el inventario." />
          <Button variant="outline" onClick={() => setReloadKey((k) => k + 1)}>
            Reintentar
          </Button>
        </div>
      )}
      {!items && !loadError && <Spinner />}
      {items?.length === 0 && !loadError && (
        <p className="py-8 text-center text-sm text-slate-500">No hay números de serie con estos filtros.</p>
      )}

      <ul className="space-y-3">
        {items?.map((i) => (
          <SerialCard key={i.id} item={i} onUpdated={replace} />
        ))}
      </ul>
      {hasMore && (
        <Button variant="outline" onClick={() => void loadMore()}>
          Ver más
        </Button>
      )}
    </div>
  )
}

function SerialCard({ item, onUpdated }: { item: Item; onUpdated: (i: Item) => void }) {
  const [blocking, setBlocking] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function setStatus(status: 'disponible' | 'bloqueado', notes: string | null) {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('inventory_items')
      .update({ status, notes })
      .eq('id', item.id)
      .select(SELECT)
      .single()
    setBusy(false)
    if (err) {
      setError(err.hint === 'sold_locked' ? 'Un equipo vendido no se puede cambiar.' : 'No se pudo guardar.')
      return
    }
    setBlocking(false)
    setNote('')
    onUpdated(data)
  }

  return (
    <li className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-mono font-semibold text-slate-900">{item.serial}</p>
          <p className="text-sm text-slate-600">
            {item.products?.name} · {item.products ? btuFmt.format(item.products.btu) : '—'} BTU
          </p>
          <p className="text-xs text-slate-500">
            {item.stores?.name} · cargado {dateFmt.format(new Date(item.created_at))}
          </p>
          {item.notes && <p className="mt-1 text-xs text-slate-600">Nota: {item.notes}</p>}
        </div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', inventoryBadge[item.status])}>
          {inventoryStatusLabels[item.status]}
        </span>
      </div>

      {item.status === 'disponible' &&
        (blocking ? (
          <div className="mt-3 space-y-2">
            <label htmlFor={`note-${item.id}`} className="text-sm font-medium text-slate-700">
              Motivo del bloqueo
            </label>
            <input
              id={`note-${item.id}`}
              className={inputClass}
              maxLength={300}
              value={note}
              placeholder="Ej. equipo dañado, en revisión"
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="py-2.5 text-sm" onClick={() => setBlocking(false)} disabled={busy}>
                Cancelar
              </Button>
              <Button
                variant="secondary"
                className="py-2.5 text-sm"
                loading={busy}
                disabled={note.trim().length < 3}
                onClick={() => void setStatus('bloqueado', note.trim())}
              >
                Bloquear
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" className="mt-3 py-2.5 text-sm" onClick={() => setBlocking(true)}>
            <Ban className="size-4" aria-hidden />
            Bloquear
          </Button>
        ))}
      {item.status === 'bloqueado' && (
        <Button
          variant="outline"
          className="mt-3 py-2.5 text-sm"
          loading={busy}
          onClick={() => void setStatus('disponible', null)}
        >
          <RotateCcw className="size-4" aria-hidden />
          Desbloquear
        </Button>
      )}
      <div className="mt-2">
        <ErrorAlert message={error} />
      </div>
    </li>
  )
}

function AddSerialForm({
  products,
  stores,
  onDone,
  onCancel,
}: {
  products: Product[]
  stores: Store[]
  onDone: () => void
  onCancel: () => void
}) {
  const [serial, setSerial] = useState('')
  const [productId, setProductId] = useState('')
  const [storeId, setStoreId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clean = normalizeSerial(serial)
  const serialOk = SERIAL_PATTERN.test(clean)
  const valid = serialOk && productId !== '' && storeId !== ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    const product = products.find((p) => p.id === productId)
    const store = stores.find((s) => s.id === storeId)
    if (!supabase || !valid || !product || !store) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('admin_import_inventory', {
      p_rows: [{ serial: clean, product_code: product.code, store_code: store.code }],
    })
    setBusy(false)
    if (err) {
      setError(importErrorsByHint[err.hint ?? ''] ?? 'No se pudo guardar. Inténtalo de nuevo.')
      return
    }
    const result = data as ImportResult
    if (result.rows_ok !== 1) {
      setError(result.errors[0]?.error ?? 'No se pudo guardar.')
      return
    }
    onDone()
  }

  if (products.length === 0 || stores.length === 0) {
    return (
      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p>Primero necesitas al menos un producto activo y una tienda activa.</p>
        <Button variant="outline" onClick={onCancel}>
          Volver
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <p className="font-semibold">Agregar número de serie</p>
      <Field
        id="serial"
        label="Número de serie"
        error={serial && !serialOk ? 'De 4 a 50 caracteres: letras, números y / . _ -' : null}
      >
        <input
          id="serial"
          className={cn(inputClass, 'font-mono uppercase')}
          value={serial}
          maxLength={60}
          autoCapitalize="characters"
          autoComplete="off"
          onChange={(e) => setSerial(e.target.value)}
        />
      </Field>
      <Field id="serial-product" label="Producto">
        <select id="serial-product" className={inputClass} value={productId} onChange={(e) => setProductId(e.target.value)}>
          <option value="">Elige un producto</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.code})
            </option>
          ))}
        </select>
      </Field>
      <Field id="serial-store" label="Tienda">
        <select id="serial-store" className={inputClass} value={storeId} onChange={(e) => setStoreId(e.target.value)}>
          <option value="">Elige una tienda</option>
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" variant="secondary" loading={busy} disabled={!valid}>
          Guardar
        </Button>
      </div>
    </form>
  )
}
