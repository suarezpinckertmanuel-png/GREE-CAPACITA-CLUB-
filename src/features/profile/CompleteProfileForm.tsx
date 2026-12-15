import { UserRoundCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { normalizeCi } from '@/features/auth/ci'
import { supabase } from '@/lib/supabase'
import { BOLIVIA_CITIES, type Role, type Store } from './types'
import { useMyProfile } from './my-profile-context'

const errorsByHint: Record<string, string> = {
  ci_mismatch: 'El CI no coincide con el que usaste para crear tu cuenta.',
  invalid_ci: 'El CI no es válido.',
  invalid_role: 'Elige un tipo de usuario válido.',
  invalid_store: 'La tienda elegida ya no está disponible.',
  invalid_data: 'Revisa tu nombre y tu ciudad.',
  already_used: 'Ese CI o celular ya está registrado en otro perfil. Comunícate con Mainter Proyectos.',
  phone_missing: 'Tu cuenta no tiene un celular registrado. Comunícate con Mainter Proyectos.',
  profile_exists: 'Tu perfil ya estaba completo.',
}

/** Formulario para completar el perfil después de crear la cuenta. */
export function CompleteProfileForm() {
  const { refresh } = useMyProfile()
  const [roles, setRoles] = useState<Pick<Role, 'code' | 'name'>[]>([])
  const [stores, setStores] = useState<Pick<Store, 'id' | 'name' | 'city'>[]>([])
  const [loadError, setLoadError] = useState(false)
  const [fullName, setFullName] = useState('')
  const [ci, setCi] = useState('')
  const [city, setCity] = useState('')
  const [roleCode, setRoleCode] = useState('')
  const [storeId, setStoreId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    void (async () => {
      const [r, s] = await Promise.all([
        client.from('roles').select('code, name').eq('is_admin', false).eq('is_active', true).order('name'),
        client.from('stores').select('id, name, city').eq('is_active', true).order('name'),
      ])
      if (r.error || s.error) {
        setLoadError(true)
        return
      }
      setRoles(r.data)
      setStores(s.data)
    })()
  }, [])

  const ciOk = normalizeCi(ci) !== null
  const canSubmit = fullName.trim().length >= 3 && ciOk && city.trim().length > 0 && roleCode !== ''

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !canSubmit || busy) return
    setError(null)
    setBusy(true)
    const { error: err } = await supabase.rpc('register_profile', {
      p_full_name: fullName.trim(),
      p_ci: ci,
      p_city: city.trim(),
      p_role_code: roleCode,
      p_store_id: storeId || undefined,
    })
    setBusy(false)
    if (err) {
      setError(errorsByHint[err.hint ?? ''] ?? 'No se pudo guardar tu perfil. Inténtalo de nuevo en unos minutos.')
      if (err.hint === 'profile_exists') void refresh()
      return
    }
    await refresh()
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div>
        <UserRoundCheck className="size-8 text-gree-blue" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Completa tu perfil</h1>
        <p className="mt-1 text-sm text-slate-600">
          Mainter Proyectos revisará tus datos para aprobar tu participación en el programa.
        </p>
      </div>

      <ErrorAlert message={loadError ? 'No se pudieron cargar las opciones. Recarga la página.' : null} />

      <div className="space-y-4">
        <Field id="full_name" label="Nombre completo">
          <input
            id="full_name"
            autoComplete="name"
            maxLength={160}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className={inputClass}
            required
          />
        </Field>

        <Field
          id="ci"
          label="Carnet de identidad (CI)"
          help="El mismo con el que creaste tu cuenta."
          error={ci && !ciOk ? 'Solo el número y, si tiene, el complemento con guion (1234567-1B).' : null}
        >
          <input
            id="ci"
            autoCapitalize="characters"
            maxLength={20}
            value={ci}
            onChange={(e) => setCi(e.target.value)}
            className={inputClass}
            required
          />
        </Field>

        <Field id="city" label="Ciudad">
          <input
            id="city"
            list="cities"
            autoComplete="address-level2"
            maxLength={80}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className={inputClass}
            required
          />
          <datalist id="cities">
            {BOLIVIA_CITIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>

        <Field id="role" label="¿Cómo participas en el programa?">
          <select id="role" value={roleCode} onChange={(e) => setRoleCode(e.target.value)} className={inputClass} required>
            <option value="" disabled>
              Elige una opción
            </option>
            {roles.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>

        {stores.length > 0 && (
          <Field id="store" label="Tienda" help="Opcional. Elige la tienda con la que trabajas.">
            <select id="store" value={storeId} onChange={(e) => setStoreId(e.target.value)} className={inputClass}>
              <option value="">Ninguna / no aplica</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.city})
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>

      <ErrorAlert message={error} />

      <Button type="submit" disabled={!canSubmit} loading={busy}>
        Enviar para aprobación
      </Button>
    </form>
  )
}
