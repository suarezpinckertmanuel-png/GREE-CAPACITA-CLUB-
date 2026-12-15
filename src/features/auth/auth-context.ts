import type { Session, User } from '@supabase/supabase-js'
import { createContext } from 'react'

export type AuthStatus =
  /** Supabase todavía no está configurado (faltan variables de entorno). */
  | 'unconfigured'
  /** Comprobando si hay una sesión guardada. */
  | 'loading'
  | 'signed-out'
  | 'signed-in'

export type AuthContextValue = {
  status: AuthStatus
  session: Session | null
  user: User | null
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
