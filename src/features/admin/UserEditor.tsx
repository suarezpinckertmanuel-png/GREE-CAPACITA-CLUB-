import { useEffect, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Opt = { id: string; name: string; city: string; is_active: boolean }
type RoleOpt = { code: string; name: string }

const HINTS: Record<string, string> = {
  own_account: 'No puedes cambiar tu propio tipo de usuario.',
  invalid_role: 'Ese tipo de usuario no está disponible.',
  invalid_store: 'Una de las tiendas ya no existe.',
  invalid_primary: 'La tienda principal debe estar marcada.',
  no_permission: 'Solo Mainter puede hacer este cambio.',
}

/** Mainter cambia el tipo de usuario y las tiendas vinculadas de un participante. */
export function UserEditor({
  userId,
  roleCode,
  primaryStore,
  isSelf,
  onClose,
  onSaved,
}: {
  userId: string
  roleCode: string
  primaryStore: string | null
  isSelf: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const [roles, setRoles] = useState<RoleOpt[] | null | undefined>(undefined)
  const [stores, setStores] = useState<Opt[]>([])
  const [role, setRole] = useState(roleCode)
  const [linked, setLinked] = useState<string[]>([])
  const [primary, setPrimary] = useState<string | null>(primaryStore)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    void Promise.all([
      supabase.from('roles').select('code, name').eq('is_active', true).order('name'),
      supabase.from('stores').select('id, name, city, is_active').order('name'),
      supabase.from('store_users').select('store_id').eq('user_id', userId).eq('is_active', true),
    ]).then(([r, s, l]) => {
      if (r.error || s.error || l.error) {
        setRoles(null)
        return
      }
      setRoles(r.data)
      setStores(s.data)
      setLinked(l.data.map((x) => x.store_id))
    })
  }, [userId])

  function toggle(id: string) {
    const next = linked.includes(id) ? linked.filter((x) => x !== id) : [...linked, id]
    setLinked(next)
    if (primary && !next.includes(primary)) setPrimary(null)
  }

  async function save() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('admin_update_user', {
      p_user_id: userId,
      p_role_code: role,
      p_store_ids: linked,
      p_primary_store: primary,
    })
    setBusy(false)
    if (err) {
      setError(HINTS[err.hint ?? ''] ?? 'No se pudo guardar. Inténtalo de nuevo.')
      return
    }
    onSaved()
  }

  if (roles === undefined) return <Spinner />
  if (roles === null) return <ErrorAlert message="No se pudieron cargar los tipos y tiendas." />

  return (
    <div className="mt-4 space-y-3 rounded-lg bg-slate-50 p-3">
      <div>
        <label className="text-sm font-medium text-slate-700" htmlFor={`role-${userId}`}>
          Tipo de usuario
        </label>
        <select
          id={`role-${userId}`}
          className={cn(inputClass, 'py-2.5')}
          value={role}
          disabled={isSelf}
          onChange={(e) => setRole(e.target.value)}
        >
          {roles.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
        {isSelf && <p className="mt-1 text-xs text-slate-500">No puedes cambiar tu propio tipo.</p>}
      </div>

      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Tiendas vinculadas</legend>
        <p className="text-xs text-slate-500">La tienda principal es la que se propone al registrar ventas y en Retail.</p>
        <ul className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
          {stores.map((s) => {
            const on = linked.includes(s.id)
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                <label className="flex min-w-0 items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-gree-blue" checked={on} onChange={() => toggle(s.id)} />
                  <span className="truncate">
                    {s.name} <span className="text-slate-500">· {s.city}</span>
                    {!s.is_active && <span className="text-xs text-red-600"> (inactiva)</span>}
                  </span>
                </label>
                {on && (
                  <label className="flex shrink-0 items-center gap-1 text-xs text-slate-600">
                    <input
                      type="radio"
                      name={`primary-${userId}`}
                      className="accent-gree-blue"
                      checked={primary === s.id}
                      onChange={() => setPrimary(s.id)}
                    />
                    Principal
                  </label>
                )}
              </li>
            )
          })}
        </ul>
      </fieldset>

      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="py-2.5 text-sm" disabled={busy} onClick={onClose}>
          Cancelar
        </Button>
        <Button variant="secondary" className="py-2.5 text-sm" loading={busy} onClick={() => void save()}>
          Guardar cambios
        </Button>
      </div>
    </div>
  )
}
