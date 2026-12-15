import { useEffect, useState } from 'react'
import { supabaseEnv } from './env'

export type SupabaseHealth =
  | { state: 'missing' }
  | { state: 'invalid'; reason: string }
  | { state: 'checking' }
  | { state: 'ok'; host: string }
  | { state: 'unreachable'; host: string }

/**
 * Comprueba de verdad que el proyecto de Supabase responde con la clave configurada
 * (consulta el estado del servicio de autenticación). No lee ni escribe datos.
 */
export function useSupabaseHealth(): SupabaseHealth {
  const [health, setHealth] = useState<SupabaseHealth>(() =>
    supabaseEnv.state === 'ok' ? { state: 'checking' } : supabaseEnv,
  )

  useEffect(() => {
    if (supabaseEnv.state !== 'ok') return
    const { url, key } = supabaseEnv
    const host = new URL(url).host
    const controller = new AbortController()

    fetch(`${url}/auth/v1/health`, { headers: { apikey: key }, signal: controller.signal })
      .then((res) => setHealth(res.ok ? { state: 'ok', host } : { state: 'unreachable', host }))
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setHealth({ state: 'unreachable', host })
        return err
      })

    return () => controller.abort()
  }, [])

  return health
}
