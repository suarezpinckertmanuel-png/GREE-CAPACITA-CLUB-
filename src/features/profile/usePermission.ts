import { useEffect, useState } from 'react'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { supabase } from '@/lib/supabase'

/**
 * Indica si el tipo de usuario (aprobado) tiene un permiso, por ejemplo
 * sales.register o redemptions.request. null = consultando.
 * Solo sirve para mostrar u ocultar opciones: el servidor vuelve a validar.
 */
export function usePermission(permission: string): boolean | null {
  const { profile } = useMyProfile()
  const role = profile?.status === 'aprobado' ? profile.role_code : null
  const [result, setResult] = useState<{ key: string; can: boolean } | null>(null)
  const key = `${role}:${permission}`

  useEffect(() => {
    if (!role || !supabase) return
    let active = true
    void supabase
      .from('role_permissions')
      .select('permission_code')
      .eq('role_code', role)
      .eq('permission_code', permission)
      .then(({ data }) => {
        if (active) setResult({ key: `${role}:${permission}`, can: (data?.length ?? 0) > 0 })
      })
    return () => {
      active = false
    }
  }, [role, permission])

  if (!role) return false
  return result?.key === key ? result.can : null
}
