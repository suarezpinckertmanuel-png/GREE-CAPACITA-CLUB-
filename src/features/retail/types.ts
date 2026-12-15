import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'

export type RetailCheckin = Database['public']['Tables']['retail_checkins']['Row']
export type RetailDemo = Database['public']['Tables']['retail_demos']['Row']
export type RetailStatus = Database['public']['Enums']['retail_status']
export type StoreSummary = Database['public']['Functions']['retail_store_summary']['Returns'][number]
export type RetailRankingRow = Database['public']['Functions']['retail_ranking']['Returns'][number]

export const RETAIL_PHOTOS_BUCKET = 'retail-photos'

export const retailLevelLabels: Record<string, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' }
export const retailLevelBadge: Record<string, string> = {
  bronze: 'bg-orange-100 text-orange-900',
  silver: 'bg-slate-200 text-slate-800',
  gold: 'bg-mainter-yellow/40 text-slate-900',
}

export const retailStatusLabels: Record<RetailStatus, string> = {
  pendiente: 'En revisión',
  confirmado: 'Confirmado',
  rechazado: 'Rechazado',
}
export const retailStatusBadge: Record<RetailStatus, string> = {
  pendiente: 'bg-amber-100 text-amber-800',
  confirmado: 'bg-emerald-100 text-emerald-800',
  rechazado: 'bg-red-100 text-red-800',
}

export function retailErrorMessage(hint: string | undefined): string {
  switch (hint) {
    case 'already_checked_in':
      return 'Esta tienda ya tiene check-in esta semana.'
    case 'demo_limit':
      return 'Llegaste al máximo de demos de esa semana.'
    case 'photo_required':
      return 'La foto es obligatoria.'
    case 'invalid_photo':
      return 'La foto no es válida. Vuelve a tomarla.'
    case 'not_linked':
      return 'No estás vinculado a esa tienda. Pide a Mainter que te vincule.'
    case 'invalid_date':
      return 'La fecha no es válida (máximo 7 días atrás, no futura).'
    case 'no_permission':
      return 'Tu tipo de usuario no puede hacer esto.'
    default:
      return 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.'
  }
}

/** Sube la foto (ya comprimida) a la carpeta privada del usuario. */
export async function uploadRetailPhoto(userId: string, blob: Blob): Promise<string> {
  if (!supabase) throw new Error('no_client')
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from(RETAIL_PHOTOS_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw error
  return path
}

/** Enlace temporal (10 minutos) para ver una foto privada Retail. */
export async function retailPhotoUrl(path: string): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.storage.from(RETAIL_PHOTOS_BUCKET).createSignedUrl(path, 600)
  return data?.signedUrl ?? null
}
