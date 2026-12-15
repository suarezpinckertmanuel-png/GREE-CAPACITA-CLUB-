import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Balance, Milestone, MilestoneAchievement } from './types'

export type PointsSummary = {
  balance: Balance
  milestones: Milestone[]
  achievements: MilestoneAchievement[]
}

export async function fetchPointsSummary(userId: string): Promise<PointsSummary | null> {
  if (!supabase) return null
  const [b, m, a] = await Promise.all([
    supabase.from('user_balances').select('points, stamps').eq('user_id', userId).maybeSingle(),
    supabase.from('milestones').select('*').order('stamps_required'),
    supabase.from('milestone_achievements').select('*').eq('user_id', userId),
  ])
  if (b.error || m.error || a.error) return null
  return {
    balance: { points: Number(b.data?.points ?? 0), stamps: Number(b.data?.stamps ?? 0) },
    milestones: m.data,
    achievements: a.data,
  }
}

/** Saldo de puntos y sellos, hitos y logros del usuario (leídos del servidor). */
export function usePointsSummary(userId: string | undefined) {
  const [data, setData] = useState<{ uid: string; summary: PointsSummary | null } | null>(null)
  useEffect(() => {
    if (!userId) return
    let active = true
    void fetchPointsSummary(userId).then((summary) => {
      if (active) setData({ uid: userId, summary })
    })
    return () => {
      active = false
    }
  }, [userId])
  if (!userId || data?.uid !== userId) return { loading: true, summary: null }
  return { loading: false, summary: data.summary }
}
