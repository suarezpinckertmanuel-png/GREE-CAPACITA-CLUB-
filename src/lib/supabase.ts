import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { supabaseEnv } from './env'

/**
 * Cliente único de Supabase para toda la app.
 *
 * Es `null` mientras el proyecto de Supabase no esté configurado (Fase 2).
 * Ningún componente debe crear su propio cliente: siempre se importa este.
 */
export const supabase: SupabaseClient<Database> | null =
  supabaseEnv.state === 'ok'
    ? createClient<Database>(supabaseEnv.url, supabaseEnv.key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null
