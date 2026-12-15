import { supabase } from '@/lib/supabase'
import type { Database } from '@/types/database'
import { levelLabels, type UserLevel } from '@/features/points/types'

export type Reward = Database['public']['Tables']['reward_catalog']['Row']
export type Redemption = Database['public']['Tables']['redemptions']['Row']
export type RedemptionEvent = Database['public']['Tables']['redemption_events']['Row']
export type RedemptionStatus = Database['public']['Enums']['redemption_status']

export const REWARD_IMAGES_BUCKET = 'reward-images'
/** Debe coincidir con el parámetro redemptions.max_quantity (el servidor lo valida). */
export const MAX_QUANTITY = 5

export const redemptionStatusLabels: Record<RedemptionStatus, string> = {
  solicitado: 'Solicitado',
  aprobado: 'Aprobado',
  preparado: 'Preparado',
  entregado: 'Entregado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
}

export const redemptionStatusHelp: Record<RedemptionStatus, string> = {
  solicitado: 'Mainter revisará tu pedido.',
  aprobado: 'Mainter aprobó tu canje y lo está preparando.',
  preparado: 'Tu premio está listo. Mainter coordinará la entrega.',
  entregado: 'Premio entregado.',
  rechazado: 'Mainter no aprobó el canje. Te devolvimos los puntos.',
  cancelado: 'Cancelaste el canje. Te devolvimos los puntos.',
}

export const redemptionBadge: Record<RedemptionStatus, string> = {
  solicitado: 'bg-amber-100 text-amber-800',
  aprobado: 'bg-sky-100 text-sky-800',
  preparado: 'bg-indigo-100 text-indigo-800',
  entregado: 'bg-emerald-100 text-emerald-800',
  rechazado: 'bg-red-100 text-red-800',
  cancelado: 'bg-slate-200 text-slate-700',
}

export function rewardImageUrl(path: string | null): string | null {
  if (!path || !supabase) return null
  return supabase.storage.from(REWARD_IMAGES_BUCKET).getPublicUrl(path).data.publicUrl
}

const LEVEL_ORDER: UserLevel[] = ['registrado', 'verificado', 'embajador']
const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: 'America/La_Paz' })

/** Motivo por el que un premio no se puede canjear ahora (null = disponible). */
export function unavailableReason(r: Reward, level: UserLevel, now = new Date()): string | null {
  if (!r.is_active) return 'No disponible'
  if (r.available_from && new Date(r.available_from) > now) return `Disponible desde el ${dateFmt.format(new Date(r.available_from))}`
  if (r.available_until && new Date(r.available_until) < now) return 'Ya no está disponible'
  if (r.min_level && LEVEL_ORDER.indexOf(level) < LEVEL_ORDER.indexOf(r.min_level))
    return `Solo nivel ${levelLabels[r.min_level]} o superior`
  if (r.stock !== null && r.stock <= 0) return 'Agotado'
  return null
}

export function redeemErrorMessage(hint: string | undefined): string {
  switch (hint) {
    case 'insufficient_points':
      return 'No tienes puntos suficientes para este canje.'
    case 'out_of_stock':
      return 'No hay stock suficiente de este premio.'
    case 'user_limit':
      return 'Ya alcanzaste el máximo permitido de este premio.'
    case 'level_required':
      return 'Este premio es para un nivel mayor al tuyo.'
    case 'inactive':
    case 'expired':
    case 'not_yet_available':
    case 'not_found':
      return 'Este premio no está disponible en este momento.'
    case 'invalid_quantity':
      return 'La cantidad no es válida.'
    case 'no_permission':
      return 'Tu tipo de usuario no puede solicitar canjes.'
    case 'cancel_disabled':
      return 'Los canjes no se pueden cancelar.'
    case 'invalid_transition':
      return 'Este canje ya cambió de estado. Actualiza la pantalla.'
    default:
      return 'No se pudo completar. Revisa tu conexión e intenta de nuevo.'
  }
}
