import { Pencil, Plus, Power } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import type { Milestone } from '@/features/points/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const sortMilestones = (list: Milestone[]) => [...list].sort((a, b) => a.stamps_required - b.stamps_required)

/** Panel Mainter: hitos de sellos y sus premios (se desactivan, no se borran). */
export function AdminMilestonesPage() {
  const [items, setItems] = useState<Milestone[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [editing, setEditing] = useState<Milestone | 'new' | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('milestones')
      .select('*')
      .order('stamps_required')
      .then(({ data, error }) => {
        if (!active) return
        setLoadError(!!error)
        setItems(data ?? [])
      })
    return () => {
      active = false
    }
  }, [])

  function saved(m: Milestone) {
    setItems((prev) => sortMilestones([...(prev ?? []).filter((x) => x.id !== m.id), m]))
    setEditing(null)
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Hitos de sellos" subtitle="Premios que se ganan al juntar sellos." />
      {editing ? (
        <MilestoneForm item={editing === 'new' ? null : editing} onSaved={saved} onCancel={() => setEditing(null)} />
      ) : (
        <Button variant="secondary" onClick={() => setEditing('new')}>
          <Plus className="size-5" aria-hidden />
          Nuevo hito
        </Button>
      )}
      {loadError && <ErrorAlert message="No se pudieron cargar los hitos." />}
      {!items && !loadError && <Spinner />}
      <ul className="space-y-3">
        {items?.map((m) => (
          <MilestoneCard key={m.id} item={m} onEdit={() => setEditing(m)} onUpdated={saved} />
        ))}
      </ul>
    </div>
  )
}

function MilestoneCard({ item, onEdit, onUpdated }: { item: Milestone; onEdit: () => void; onUpdated: (m: Milestone) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function toggle() {
    if (!supabase) return
    setBusy(true)
    const { data, error: err } = await supabase
      .from('milestones')
      .update({ is_active: !item.is_active })
      .eq('id', item.id)
      .select('*')
      .single()
    setBusy(false)
    if (err) setError('No se pudo guardar.')
    else onUpdated(data)
  }
  return (
    <li className={cn('rounded-xl border border-slate-200 p-4', !item.is_active && 'bg-slate-50')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-2xl font-bold text-gree-orange tabular-nums">{item.stamps_required}</p>
          <p className="text-xs text-slate-500">sellos</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{item.reward_name}</p>
          {item.reward_description && <p className="text-sm text-slate-600">{item.reward_description}</p>}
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

function MilestoneForm({ item, onSaved, onCancel }: { item: Milestone | null; onSaved: (m: Milestone) => void; onCancel: () => void }) {
  const [stamps, setStamps] = useState(item ? String(item.stamps_required) : '')
  const [name, setName] = useState(item?.reward_name ?? '')
  const [desc, setDesc] = useState(item?.reward_description ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const n = Number(stamps)
  const valid = Number.isInteger(n) && n > 0 && n <= 10000 && name.trim().length >= 2

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !valid) return
    setBusy(true)
    setError(null)
    const values = { stamps_required: n, reward_name: name.trim(), reward_description: desc.trim() || null }
    const q = item ? supabase.from('milestones').update(values).eq('id', item.id) : supabase.from('milestones').insert(values)
    const { data, error: err } = await q.select('*').single()
    setBusy(false)
    if (err) {
      setError(err.code === '23505' ? 'Ya existe un hito con esa cantidad de sellos.' : 'No se pudo guardar el hito.')
      return
    }
    onSaved(data)
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <p className="font-semibold">{item ? 'Editar hito' : 'Nuevo hito'}</p>
      <Field id="ms-stamps" label="Sellos necesarios">
        <input id="ms-stamps" className={inputClass} inputMode="numeric" value={stamps} onChange={(e) => setStamps(e.target.value)} />
      </Field>
      <Field id="ms-name" label="Premio">
        <input id="ms-name" className={inputClass} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field id="ms-desc" label="Descripción (opcional)">
        <input id="ms-desc" className={inputClass} maxLength={300} value={desc} onChange={(e) => setDesc(e.target.value)} />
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
