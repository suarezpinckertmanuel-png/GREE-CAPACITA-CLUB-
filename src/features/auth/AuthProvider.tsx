import type { Session } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context'

/**
 * Mantiene la sesión de Supabase Auth disponible para toda la app.
 *
 * Importante: esto solo sirve para mostrar u ocultar pantallas. Los permisos
 * reales se aplican en la base de datos (RLS), nunca aquí.
 * El inicio de sesión por SMS (OTP) se implementa en la Fase 4.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<AuthStatus>(supabase ? 'loading' : 'unconfigured')

  useEffect(() => {
    if (!supabase) return
    const client = supabase

    client.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setStatus(data.session ? 'signed-in' : 'signed-out')
    })

    const { data } = client.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setStatus(newSession ? 'signed-in' : 'signed-out')
    })

    return () => data.subscription.unsubscribe()
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      session,
      user: session?.user ?? null,
      signOut: async () => {
        await supabase?.auth.signOut()
      },
    }),
    [status, session],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
