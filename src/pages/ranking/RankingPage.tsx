import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Spinner } from '@/components/ui/Spinner'
import { usePermission } from '@/features/profile/usePermission'
import { WeekRanking, WinnersHistory } from '@/features/ranking/RankingView'
import { cn } from '@/lib/utils'

/** Ranking semanal y ganadores de semanas anteriores. */
export function RankingPage() {
  const canView = usePermission('rankings.view')
  const [tab, setTab] = useState<'semana' | 'ganadores'>('semana')

  if (canView === null) return <Spinner />
  return (
    <div className="space-y-5">
      <div>
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
          <ArrowLeft className="size-4" aria-hidden />
          Inicio
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Ranking semanal</h1>
        <p className="text-sm text-slate-600">Gana la semana quien tenga más equipos confirmados.</p>
      </div>
      {!canView ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          Tu tipo de usuario todavía no tiene acceso a los rankings. Mainter lo habilitará más adelante.
        </p>
      ) : (
        <>
          <div className="flex gap-2" role="tablist">
            {(
              [
                ['semana', 'Por semana'],
                ['ganadores', 'Ganadores'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  'flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold',
                  tab === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'semana' ? <WeekRanking /> : <WinnersHistory />}
        </>
      )}
    </div>
  )
}
