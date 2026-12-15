import { ChevronLeft, ChevronRight, Crown, Medal, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Spinner } from '@/components/ui/Spinner'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { addDays, currentWeekStart, unitsLabel, weekLabel, type RankingRow, type WinnerRow } from './types'

const medal = ['text-amber-500', 'text-slate-400', 'text-orange-700']

/** Ranking semanal de una semana (navegable) y su tabla. */
export function WeekRanking({ reload = 0 }: { reload?: number }) {
  const thisWeek = currentWeekStart()
  const [week, setWeek] = useState(thisWeek)
  const [data, setData] = useState<{ week: string; rows: RankingRow[] | null } | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('ranking_week', { p_week: week }).then(({ data: rows, error }) => {
      if (active) setData({ week, rows: error ? null : rows })
    })
    return () => {
      active = false
    }
  }, [week, reload])

  const loading = !data || data.week !== week
  const rows = data?.rows ?? []
  const closed = rows[0]?.is_closed ?? week < thisWeek
  const me = rows.find((r) => r.is_me)

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          className="grid size-10 place-items-center rounded-xl border border-slate-200"
          aria-label="Semana anterior"
          onClick={() => setWeek((w) => addDays(w, -7))}
        >
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold">{week === thisWeek ? 'Esta semana' : closed ? 'Semana cerrada' : 'Semana'}</p>
          <p className="text-xs text-slate-500">{weekLabel(week)}</p>
        </div>
        <button
          className="grid size-10 place-items-center rounded-xl border border-slate-200 disabled:opacity-30"
          aria-label="Semana siguiente"
          disabled={week >= thisWeek}
          onClick={() => setWeek((w) => addDays(w, 7))}
        >
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>

      {week === thisWeek && (
        <p className="text-xs text-slate-500">
          Cuentan los equipos de ventas confirmadas por Mainter esta semana (lunes a domingo). El ganador se define al
          cerrar el domingo a medianoche.
        </p>
      )}

      {loading ? (
        <Spinner />
      ) : data?.rows === null ? (
        <ErrorAlert message="No se pudo cargar el ranking." />
      ) : rows.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          {week === thisWeek
            ? 'Todavía no hay equipos confirmados esta semana. ¡La primera venta confirmada te pone arriba!'
            : 'No hubo equipos confirmados en esta semana.'}
        </p>
      ) : (
        <>
          {me && (
            <div className="flex items-center justify-between rounded-xl bg-gree-blue p-4 text-white">
              <div>
                <p className="text-xs text-white/70 uppercase">Tu posición</p>
                <p className="text-3xl font-bold tabular-nums">#{me.rank_position}</p>
              </div>
              <p className="text-right text-sm">
                <span className="block text-2xl font-bold tabular-nums">{me.units}</span>
                equipos confirmados
              </p>
            </div>
          )}
          <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {rows.map((r) => (
              <li
                key={`${r.rank_position}-${r.display_name}-${r.member_code ?? ''}`}
                className={cn('flex items-center gap-3 px-3 py-2.5', r.is_me && 'bg-gree-orange/5')}
              >
                <span className="grid w-8 shrink-0 place-items-center text-sm font-bold text-slate-500 tabular-nums">
                  {r.rank_position <= 3 ? (
                    <Medal className={cn('size-5', medal[r.rank_position - 1])} aria-label={`Puesto ${r.rank_position}`} />
                  ) : (
                    r.rank_position
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {r.display_name}
                    {r.is_me && <span className="ml-1 text-xs font-semibold text-gree-orange">(tú)</span>}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {r.city}
                    {r.member_code && !r.is_me && ` · ${r.member_code}`}
                  </span>
                </span>
                {r.is_winner && <Crown className="size-4 shrink-0 text-amber-500" aria-label="Ganador de la semana" />}
                <span className="shrink-0 text-sm font-semibold tabular-nums">{unitsLabel(r.units)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

/** Historial de ganadores semanales (semanas cerradas). */
export function WinnersHistory({ reload = 0 }: { reload?: number }) {
  const [rows, setRows] = useState<WinnerRow[] | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('weekly_winners', { p_limit: 26 }).then(({ data, error }) => {
      if (active) setRows(error ? null : data)
    })
    return () => {
      active = false
    }
  }, [reload])

  if (rows === undefined) return <Spinner />
  if (rows === null) return <ErrorAlert message="No se pudo cargar el historial." />
  if (rows.length === 0)
    return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Todavía no terminó ninguna semana con ranking.</p>

  const weeks = [...new Set(rows.map((r) => r.week_start))]
  return (
    <ul className="space-y-2">
      {weeks.map((w) => {
        const winners = rows.filter((r) => r.week_start === w && r.display_name)
        return (
          <li key={w} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
            <Trophy className={cn('size-5 shrink-0', winners.length ? 'text-amber-500' : 'text-slate-300')} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-slate-500">{weekLabel(w)}</span>
              {winners.length ? (
                <span className="block text-sm font-semibold">
                  {winners.map((x) => x.display_name + (x.is_me ? ' (tú)' : '')).join(' y ')}
                  {winners.length > 1 && <span className="font-normal text-slate-500"> · empate</span>}
                </span>
              ) : (
                <span className="block text-sm text-slate-500">Sin equipos confirmados</span>
              )}
            </span>
            {winners[0]?.units != null && (
              <span className="shrink-0 text-sm font-semibold tabular-nums">{unitsLabel(winners[0].units)}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
