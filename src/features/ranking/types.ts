import type { Database } from '@/types/database'

export type RankingRow = Database['public']['Functions']['ranking_week']['Returns'][number]
export type WinnerRow = Database['public']['Functions']['weekly_winners']['Returns'][number]

const dayMonth = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const dayMonthYear = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const parse = (d: string) => new Date(`${d}T00:00:00Z`)
export const addDays = (d: string, n: number) => new Date(parse(d).getTime() + n * 86_400_000).toISOString().slice(0, 10)

/** "8 – 14 dic. 2026" para una semana que empieza el lunes d. */
export function weekLabel(weekStart: string): string {
  return `${dayMonth.format(parse(weekStart))} – ${dayMonthYear.format(parse(addDays(weekStart, 6)))}`
}

/** Lunes de la semana actual en Bolivia (UTC-4), como AAAA-MM-DD. */
export function currentWeekStart(now = new Date()): string {
  const bo = new Date(now.getTime() - 4 * 3_600_000)
  const dow = (bo.getUTCDay() + 6) % 7 // 0 = lunes
  return new Date(Date.UTC(bo.getUTCFullYear(), bo.getUTCMonth(), bo.getUTCDate() - dow)).toISOString().slice(0, 10)
}

export const unitsLabel = (n: number) => `${n} equipo${n === 1 ? '' : 's'}`
