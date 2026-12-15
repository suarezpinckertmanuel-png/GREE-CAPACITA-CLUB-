import { createContext, use } from 'react'
import type { Profile } from './types'

export type MyProfileState = {
  /** loading: consultando · ready: consultado (profile es null si aún no lo completó) · error */
  state: 'idle' | 'loading' | 'ready' | 'error'
  profile: Profile | null
  isAdmin: boolean
  refresh: () => Promise<void>
}

export const MyProfileContext = createContext<MyProfileState | null>(null)

export function useMyProfile() {
  const ctx = use(MyProfileContext)
  if (!ctx) throw new Error('useMyProfile debe usarse dentro de <MyProfileProvider>')
  return ctx
}
