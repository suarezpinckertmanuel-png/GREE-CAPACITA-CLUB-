import { Pencil, Plus, Power } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import type { Store } from '@/features/inventory/types'
import { BOLIVIA_CITIES } from '@/features/profile/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

async function fetchStores(): Promise<Store[] | null> {
  if (!supabase) return null
  const { data, error } = await supabase.from('stores').select('*').order('name')
  return error ? null : data
}

/** Panel Mainter: tiendas (se desactivan, nunca se borran). */
export function AdminStoresPage() {
  const [stores, setStores] = useState<Store[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState<Store | 'new' | null>(null)

  const load = useCallback(async () => {
    const result = await fetchStores()
    setLoadError(result === null)
    if (result) setStores(result)
  }, [])

  useEffect(() => {
    let active = true
    void fetchStores().then((result) => {
      if (!active) return
      setLoadError(result === null)
      if (result) setStores(result)
    })
    return () => {
      active = false
    }
  }, [])

  function saved(store: Store) {
    setStores((prev) => {
      const list = prev ?? []
      const exists = list.some((s) => s.id === store.id)
      return (exists ? list.map((s) => (s.id === store.id ? store : s)) : [...list, store]).sort((a, b) =>
        a.name.localeCompare(b.name, 'es'),
      )
    })
    setEditing(null)
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Tiendas" subtitle="Las tiendas se desactivan, no se borran." />

      {editing ? (
        <StoreForm store={editing === 'new' ? null : editing} onSaved={saved} onCancel={() => setEditing(null)} />
      ) : (
        <Button variant="secondary" onClick={() => setEditing('new')}>
          <Plus className="size-5" aria-hidden />
          Nueva tienda
        </Button>
      )}

      {loadError && (
        <div className="space-y-3">
          <ErrorAlert message="No se pudieron cargar las tiendas." />
          <Button variant="outline" onClick={() => void load()}>
            Reintentar
          </Button>
        </div>
      )}
      {!stores && !loadError && <Spinner />}
      {stores?.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Todavía no hay tiendas.</p>}

      <ul className="space-y-3">
        {stores?.map((s) => (
          <StoreCard key={s.id} store={s} onEdit={() => setEditing(s)} onUpdated={saved} />
        ))}
      </ul>
    </div>
  )
}

function StoreCard({ store, onEdit, onUpdated }: { store: Store; onEdit: () => void; onUpdated: (s: Store) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase
      .from('stores')
      .update({ is_active: !store.is_active })
      .eq('id', store.id)
      .select('*')
      .single()
    setBusy(false)
    if (err) setError('No se pudo guardar el cambio.')
    else onUpdated(data)
  }

  return (
    <li className={cn('rounded-xl border border-slate-200 p-4', !store.is_active && 'bg-slate-50')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{store.name}</p>
          <p className="text-sm text-slate-600">
            <span className="font-mono">{store.code}</span> · {store.city}
          </p>
          {store.address && <p className="text-xs text-slate-500">{store.address}</p>}
        </div>
        <span
          className={cn(
            'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
            store.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700',
          )}
        >
          {store.is_active ? 'Activa' : 'Inactiva'}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button variant="outline" className="py-2.5 text-sm" onClick={onEdit}>
          <Pencil className="size-4" aria-hidden />
          Editar
        </Button>
        <Button variant="outline" className="py-2.5 text-sm" loading={busy} onClick={() => void toggle()}>
          <Power className="size-4" aria-hidden />
          {store.is_active ? 'Desactivar' : 'Activar'}
        </Button>
      </div>
      <div className="mt-2">
        <ErrorAlert message={error} />
      </div>
    </li>
  )
}

function StoreForm({
  store,
  onSaved,
  onCancel,
}: {
  store: Store | null
  onSaved: (s: Store) => void
  onCancel: () => void
}) {
  const [code, setCode] = useState(store?.code ?? '')
  const [name, setName] = useState(store?.name ?? '')
  const [city, setCity] = useState(store?.city ?? '')
  const [address, setAddress] = useState(store?.address ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const cleanCode = code.trim().toUpperCase()
  const valid = /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(cleanCode) && name.trim().length >= 2 && city !== ''

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !valid) return
    setBusy(true)
    setError(null)
    const values = { code: cleanCode, name: name.trim(), city, address: address.trim() || null }
    const query = store
      ? supabase.from('stores').update(values).eq('id', store.id)
      : supabase.from('stores').insert(values)
    const { data, error: err } = await query.select('*').single()
    setBusy(false)
    if (err) {
      setError(err.code === '23505' ? 'Ya existe una tienda con ese código.' : 'No se pudo guardar la tienda.')
      return
    }
    onSaved(data)
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <p className="font-semibold">{store ? 'Editar tienda' : 'Nueva tienda'}</p>
      <Field
        id="store-code"
        label="Código de tienda"
        help="Corto y sin espacios, ej. LPZ-CENTRO. Se usa en el archivo de inventario."
      >
        <input
          id="store-code"
          className={cn(inputClass, 'font-mono uppercase')}
          value={code}
          maxLength={40}
          autoCapitalize="characters"
          onChange={(e) => setCode(e.target.value)}
        />
      </Field>
      <Field id="store-name" label="Nombre">
        <input id="store-name" className={inputClass} value={name} maxLength={160} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="store-city" label="Ciudad">
        <select id="store-city" className={inputClass} value={city} onChange={(e) => setCity(e.target.value)}>
          <option value="">Elige una ciudad</option>
          {BOLIVIA_CITIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
          {city && !BOLIVIA_CITIES.includes(city as (typeof BOLIVIA_CITIES)[number]) && <option>{city}</option>}
        </select>
      </Field>
      <Field id="store-address" label="Dirección (opcional)">
        <input
          id="store-address"
          className={inputClass}
          value={address}
          maxLength={200}
          onChange={(e) => setAddress(e.target.value)}
        />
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
