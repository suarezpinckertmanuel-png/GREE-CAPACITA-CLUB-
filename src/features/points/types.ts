import type { Database } from '@/types/database'

export type UserLevel = Database['public']['Enums']['user_level']
export type PointsEntry = Database['public']['Tables']['points_ledger']['Row']
export type StampEntry = Database['public']['Tables']['stamp_ledger']['Row']
export type Milestone = Database['public']['Tables']['milestones']['Row']
export type MilestoneAchievement = Database['public']['Tables']['milestone_achievements']['Row']
export type Balance = { points: number; stamps: number }

export const levelLabels: Record<UserLevel, string> = {
  registrado: 'Registrado',
  verificado: 'Verificado',
  embajador: 'Embajador',
}
export const LEVELS: UserLevel[] = ['registrado', 'verificado', 'embajador']

export const pointsTypeLabels: Record<string, string> = {
  sale: 'Venta',
  volume_bonus: 'Bono por volumen',
  retail_checkin: 'Check-in',
  demo: 'Demo',
  redemption: 'Canje',
  manual_adjustment: 'Ajuste',
  expiration: 'Vencimiento',
  correction: 'Corrección',
}

/** Puntos con hasta 4 decimales (la regla de redondeo está pendiente). */
export const pointsFmt = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 4 })
export const ledgerDateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short' })

export function signed(n: number): string {
  return `${n > 0 ? '+' : ''}${pointsFmt.format(n)}`
}

/** Siguiente hito activo por alcanzar (o null si ya alcanzó todos). */
export function nextMilestone(milestones: Milestone[], stamps: number): Milestone | null {
  return (
    milestones
      .filter((m) => m.is_active && m.stamps_required > stamps)
      .sort((a, b) => a.stamps_required - b.stamps_required)[0] ?? null
  )
}
