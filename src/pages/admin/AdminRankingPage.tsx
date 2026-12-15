import { CalendarCheck } from 'lucide-react'
import { useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { WeekRanking, WinnersHistory } from '@/features/ranking/RankingView'
import { supabase } from '@/lib/supabase'

/** Panel Mainter: ranking semanal con nombres completos e historial de ganadores. */
export function AdminRankingPage() {
  const [reload, setReload] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function closeWeeks() {
    if (!supabase) return
    setBusy(true)
    setMsg(null)
    setError(null)
    const { data, error: err } = await supabase.rpc('admin_close_due_weeks')
    setBusy(false)
    if (err) {
      setError('No se pudieron cerrar las semanas.')
      return
    }
    setMsg(data === 0 ? 'No había semanas pendientes de cerrar.' : `Se cerraron ${data} semana${data === 1 ? '' : 's'}.`)
    setReload((n) => n + 1)
  }

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Ranking semanal"
        subtitle="Equipos confirmados por participante, de lunes a domingo (hora de Bolivia)."
      />
      <WeekRanking reload={reload} />
      <section className="space-y-3">
        <h2 className="font-semibold">Ganadores por semana</h2>
        <p className="text-xs text-slate-500">
          Cada lunes a las 00:05 el sistema cierra la semana anterior y guarda el ganador; una semana cerrada no se
          modifica. Si hace falta, puedes cerrarlas ahora.
        </p>
        <Button variant="outline" loading={busy} onClick={() => void closeWeeks()}>
          <CalendarCheck className="size-5" aria-hidden />
          Cerrar semanas terminadas
        </Button>
        {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{msg}</p>}
        <ErrorAlert message={error} />
        <WinnersHistory reload={reload} />
      </section>
    </div>
  )
}
