import { Award, ChevronRight, Stamp } from 'lucide-react'
import { Link } from 'react-router'
import { levelLabels, nextMilestone, pointsFmt, type UserLevel } from './types'
import { usePointsSummary } from './usePointsSummary'

/** Resumen en el inicio: puntos, sellos, nivel y progreso al siguiente hito. */
export function PointsSummaryCard({ userId, level }: { userId: string; level: UserLevel }) {
  const { loading, summary } = usePointsSummary(userId)
  if (loading) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" aria-label="Cargando puntos" />
  if (!summary) return <p className="text-sm text-red-700">No se pudieron cargar tus puntos.</p>

  const { points, stamps } = summary.balance
  const next = nextMilestone(summary.milestones, stamps)
  const prev = summary.milestones
    .filter((m) => m.is_active && m.stamps_required <= stamps)
    .reduce((max, m) => Math.max(max, m.stamps_required), 0)
  const pct = next ? Math.round(((stamps - prev) / (next.stamps_required - prev)) * 100) : 100

  return (
    <Link to="/puntos" className="block rounded-xl border border-slate-200 p-4 active:bg-slate-50">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs tracking-wide text-slate-500 uppercase">Puntos disponibles</p>
          <p className="text-3xl font-bold text-gree-blue tabular-nums">{pointsFmt.format(points)}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-mainter-yellow/30 px-2.5 py-1 text-xs font-semibold text-slate-800">
          <Award className="size-3.5" aria-hidden />
          {levelLabels[level]}
        </span>
      </div>
      <div className="mt-4 flex items-center gap-2 text-sm text-slate-700">
        <Stamp className="size-4 text-gree-orange" aria-hidden />
        <span>
          <strong className="tabular-nums">{stamps}</strong> sello{stamps === 1 ? '' : 's'}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progreso al siguiente hito">
        <div className="h-full rounded-full bg-gree-orange" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-2 flex items-center justify-between text-xs text-slate-600">
        <span>
          {next
            ? `Faltan ${next.stamps_required - stamps} para: ${next.reward_name}`
            : 'Alcanzaste todos los hitos de sellos'}
        </span>
        <ChevronRight className="size-4 text-slate-400" aria-hidden />
      </p>
    </Link>
  )
}
