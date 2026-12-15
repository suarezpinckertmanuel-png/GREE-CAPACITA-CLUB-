/**
 * Lectura centralizada de variables de entorno públicas.
 *
 * Solo las variables que empiezan con VITE_ llegan al navegador, y TODO lo que
 * llega al navegador es público. Aquí solo deben existir claves pensadas para
 * ser públicas (URL del proyecto y clave "publishable"/"anon" de Supabase).
 * La seguridad real de los datos la dan las políticas RLS de la base de datos.
 */

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const rawKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''

/** Detecta si alguien pegó por error una clave secreta (service_role / sb_secret_). */
function looksLikeSecretKey(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  const parts = key.split('.')
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
      return payload?.role === 'service_role'
    } catch {
      return false
    }
  }
  return false
}

export type SupabaseEnvStatus =
  | { state: 'ok'; url: string; key: string }
  | { state: 'missing' }
  | { state: 'invalid'; reason: string }

function resolveSupabaseEnv(): SupabaseEnvStatus {
  if (!rawUrl || !rawKey) return { state: 'missing' }
  if (!/^https:\/\/.+/.test(rawUrl)) {
    return { state: 'invalid', reason: 'VITE_SUPABASE_URL debe empezar con https://' }
  }
  if (looksLikeSecretKey(rawKey)) {
    return {
      state: 'invalid',
      reason:
        'La clave configurada es SECRETA (service_role). Nunca debe usarse en la app. Use la clave publishable/anon.',
    }
  }
  return { state: 'ok', url: rawUrl, key: rawKey }
}

export const supabaseEnv = resolveSupabaseEnv()
