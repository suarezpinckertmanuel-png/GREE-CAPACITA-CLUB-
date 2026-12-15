import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '@/features/auth/useAuth'
import { supabase } from '@/lib/supabase'
import { MyProfileContext, type MyProfileState } from './my-profile-context'
import type { Profile } from './types'

type Loaded = { userId: string; state: 'loading' | 'ready' | 'error'; profile: Profile | null; isAdmin: boolean }

async function loadProfile(uid: string): Promise<Loaded> {
  if (!supabase) return { userId: uid, state: 'error', profile: null, isAdmin: false }
  const { data, error } = await supabase.from('profiles').select('*, roles(is_admin)').eq('id', uid).maybeSingle()
  if (error) return { userId: uid, state: 'error', profile: null, isAdmin: false }
  if (!data) return { userId: uid, state: 'ready', profile: null, isAdmin: false }
  const { roles, ...profile } = data
  // Solo para mostrar el acceso al panel: la seguridad real la aplica RLS.
  const isAdmin = Boolean(roles?.is_admin) && profile.status === 'aprobado'
  return { userId: uid, state: 'ready', profile, isAdmin }
}

/**
 * Perfil del usuario con sesión. Lo que se ve aquí sale de la base de datos y
 * respeta RLS: cada usuario solo puede leer su propio perfil.
 */
export function MyProfileProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  const userId = status === 'signed-in' ? (user?.id ?? null) : null
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    if (!userId) return
    let active = true
    void loadProfile(userId).then((result) => {
      if (active) setLoaded(result)
    })
    return () => {
      active = false
    }
  }, [userId])

  const current = loaded && loaded.userId === userId ? loaded : null
  const value: MyProfileState = {
    state: !userId ? 'idle' : (current?.state ?? 'loading'),
    profile: current?.profile ?? null,
    isAdmin: current?.isAdmin ?? false,
    refresh: async () => {
      if (userId) setLoaded(await loadProfile(userId))
    },
  }

  return <MyProfileContext value={value}>{children}</MyProfileContext>
}
