import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

/** Nombre del tipo de usuario (los roles son visibles para usuarios con sesión). */
export function useRoleName(code: string | undefined) {
  const [name, setName] = useState<{ code: string; name: string | undefined }>()
  useEffect(() => {
    if (!supabase || !code) return
    let active = true
    void supabase
      .from('roles')
      .select('name')
      .eq('code', code)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setName({ code, name: data?.name })
      })
    return () => {
      active = false
    }
  }, [code])
  return name && name.code === code ? name.name : undefined
}
