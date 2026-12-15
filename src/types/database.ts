/**
 * Tipos de la base de datos.
 *
 * Este archivo será REEMPLAZADO automáticamente (Fase 3) con los tipos que genera
 * Supabase a partir de las tablas reales:
 *   npx supabase gen types typescript --project-id <id> > src/types/database.ts
 *
 * Mientras no existan tablas, se deja la forma mínima que espera supabase-js.
 */
export type Database = {
  public: {
    Tables: Record<string, never>
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
