import { useEffect, useState } from 'react'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { supabase } from '@/lib/supabase'

/**
 * Indica si el tipo de usuario tiene el permiso sales.register.
 * Solo sirve para mostrar u ocultar el botón: el servidor vuelve a validar.
 */
export function useCanRegisterSales(): boolean | null {
  const { profile } = useMyProfile()
  const role = profile?.status === 'aprobado' ? profile.role_code : null
  const [result, setResult] = useState<{ role: string; can: boolean } | null>(null)

  useEffect(() => {
    if (!role || !supabase) return
    let active = true
    void supabase
      .from('role_permissions')
      .select('permission_code')
      .eq('role_code', role)
      .eq('permission_code', 'sales.register')
      .then(({ data }) => {
        if (active) setResult({ role, can: (data?.length ?? 0) > 0 })
      })
    return () => {
      active = false
    }
  }, [role])

  if (!role) return false
  return result?.role === role ? result.can : null
}
