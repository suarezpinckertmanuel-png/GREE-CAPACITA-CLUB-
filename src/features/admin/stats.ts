import { supabase } from '@/lib/supabase'

/** Respuesta de admin_stats() (ver migración admin_panel). */
export type AdminStats = {
  period: { from: string | null; to: string | null }
  users: {
    total: number
    pendiente: number
    aprobado: number
    suspendido: number
    rechazado: number
    new_in_period: number
    approved_in_period: number
    by_role: Record<string, number>
  }
  active_users: number
  active_basis: 'last_30_days' | 'period'
  sales: {
    registered: number
    pendiente: number
    en_auditoria: number
    confirmado: number
    rechazado: number
    units_confirmed: number
    btu_confirmed: number
  }
  points: { granted: number; redeemed: number; deducted: number; balance_now: number }
  stamps: { granted: number; balance_now: number }
  redemptions: Record<'total' | 'solicitado' | 'aprobado' | 'preparado' | 'entregado' | 'rechazado' | 'cancelado', number>
  retail: { checkins_confirmed: number; demos_confirmed: number; demos_with_sale: number }
  pending: { users: number; sales: number; redemptions: number; retail: number; milestones: number }
}

export async function fetchAdminStats(from: string | null, to: string | null): Promise<AdminStats | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('admin_stats', { p_from: from, p_to: to })
  return error || !data ? null : (data as unknown as AdminStats)
}

const numFmt = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 })
export const fmtNum = (n: number | string) => numFmt.format(Number(n))
