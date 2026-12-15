import { CalendarClock, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { auditReasonLabels } from '@/features/sales/types'
import type { Database } from '@/types/database'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Tab = 'auditorias' | 'automatica' | 'historial'
type AuditRow = Database['public']['Tables']['audit_queue']['Row'] & {
  sales: {
    units: number
    sale_date: string
    status: string
    invoice_number: string | null
    stores: { name: string } | null
    profiles: { full_name: string; member_code: string | null } | null
  } | null
}
type Run = Database['public']['Tables']['automation_runs']['Row']
type Preview = Database['public']['Functions']['admin_auto_confirm_preview']['Returns'][number]

const dateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: 'America/La_Paz' })
const dateTimeFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' })

const blockerLabels: Record<string, string> = {
  no_pendiente: 'ya no está pendiente',
  auditoria_abierta: 'tiene una auditoría abierta',
  sin_fotos: 'faltan fotos (etiqueta o comprobante)',
  usuario_no_aprobado: 'el participante no está aprobado',
  equipos_no_validos: 'algún equipo está bloqueado o anulado',
}
const jobLabels: Record<string, string> = {
  auto_confirm_sales: 'Confirmación automática de ventas',
  close_weekly_ranking: 'Cierre del ranking semanal',
}

/** Panel Mainter: auditorías de ventas y procesos automáticos. */
export function AdminAuditPage() {
  const [tab, setTab] = useState<Tab>('auditorias')
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title="Auditoría y procesos"
        subtitle="Ventas en auditoría, confirmación automática e historial de los procesos que corren solos."
      />
      <div className="grid grid-cols-3 gap-2" role="tablist">
        {(
          [
            ['auditorias', 'Auditorías'],
            ['automatica', 'Confirmación automática'],
            ['historial', 'Historial'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              'rounded-xl px-1.5 py-2.5 text-xs font-semibold',
              tab === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'auditorias' && <AuditsTab />}
      {tab === 'automatica' && <AutoConfirmTab />}
      {tab === 'historial' && <RunsTab />}
    </div>
  )
}

function AuditsTab() {
  const [open, setOpen] = useState(true)
  const [rows, setRows] = useState<AuditRow[] | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    void supabase
      ?.from('audit_queue')
      .select('*, sales(units, sale_date, status, invoice_number, stores(name), profiles(full_name, member_code))')
      .eq('status', open ? 'abierta' : 'cerrada')
      .order('created_at', { ascending: !open })
      .limit(200)
      .then(({ data, error }) => active && setRows(error ? null : (data as AuditRow[])))
    return () => {
      active = false
    }
  }, [open])

  const byReason = (rows ?? []).reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.reason]: (acc[r.reason] ?? 0) + 1 }), {})

  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        Una venta entra a auditoría si fue <b>elegida al azar</b> en el servidor (porcentaje en Parámetros), si le
        <b> faltan fotos</b>, si tiene <b>10 o más equipos</b>, o si Mainter la envía a mano desde Ventas.
      </p>
      <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Estado de la auditoría">
        {[true, false].map((o) => (
          <button
            key={String(o)}
            role="tab"
            aria-selected={open === o}
            onClick={() => {
              setRows(undefined)
              setOpen(o)
            }}
            className={cn('rounded-full px-3 py-2 text-sm font-medium', open === o ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700')}
          >
            {o ? 'Abiertas' : 'Cerradas'}
          </button>
        ))}
      </div>
      {rows === undefined && <Spinner />}
      {rows === null && <ErrorAlert message="No se pudieron cargar las auditorías." />}
      {rows && rows.length > 0 && (
        <p className="text-xs text-slate-600">
          {Object.entries(byReason)
            .map(([r, n]) => `${auditReasonLabels[r] ?? r}: ${n}`)
            .join(' · ')}
        </p>
      )}
      {rows && rows.length === 0 && (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          {open ? 'No hay auditorías abiertas.' : 'Todavía no se cerró ninguna auditoría.'}
        </p>
      )}
      <ul className="space-y-2">
        {rows?.map((r) => (
          <li key={r.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{r.sales?.profiles?.full_name ?? 'Venta'}</p>
                <p className="text-xs text-slate-600">
                  {r.sales?.stores?.name} · {r.sales?.units} equipo{r.sales?.units === 1 ? '' : 's'}
                  {r.sales?.invoice_number ? ` · ${r.sales.invoice_number}` : ''}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-medium text-sky-800">
                {auditReasonLabels[r.reason] ?? r.reason}
              </span>
            </div>
            {r.notes && <p className="mt-1 text-sm">{r.notes}</p>}
            <p className="mt-1 text-xs text-slate-500">
              Desde {dateTimeFmt.format(new Date(r.created_at))}
              {r.resolved_at &&
                ` · ${r.resolution === 'confirmada' ? 'Confirmada' : 'Rechazada'} el ${dateTimeFmt.format(new Date(r.resolved_at))}`}
            </p>
          </li>
        ))}
      </ul>
      {open && rows && rows.length > 0 && (
        <Link to="/admin/ventas" className="block text-center text-sm font-semibold text-gree-blue">
          Revisar estas ventas en Ventas → "En auditoría"
        </Link>
      )}
    </div>
  )
}

function AutoConfirmTab() {
  const [settings, setSettings] = useState<{ enabled: boolean; days: number } | null | undefined>(undefined)
  const [rows, setRows] = useState<Preview[] | null | undefined>(undefined)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [loadedAt, setLoadedAt] = useState(0)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void Promise.all([
      supabase.from('system_settings').select('key, value').in('key', ['sales.auto_confirm_enabled', 'sales.auto_confirm_days']),
      supabase.rpc('admin_auto_confirm_preview', { p_limit: 100 }),
    ]).then(([s, p]) => {
      if (!active) return
      if (s.error) setSettings(null)
      else {
        const get = (k: string) => s.data.find((x) => x.key === k)?.value
        setSettings({ enabled: get('sales.auto_confirm_enabled') === true, days: Number(get('sales.auto_confirm_days') ?? 30) })
      }
      setRows(p.error ? null : p.data)
      setLoadedAt(Date.now())
    })
    return () => {
      active = false
    }
  }, [reload])

  async function run() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('admin_run_auto_confirm')
    setBusy(false)
    setConfirming(false)
    if (err) {
      setError('No se pudo ejecutar el proceso. Inténtalo de nuevo.')
      return
    }
    setResult(data === 0 ? 'Listo: ninguna venta cumplía las condiciones hoy.' : `Listo: ${data} venta${data === 1 ? '' : 's'} confirmada${data === 1 ? '' : 's'} automáticamente.`)
    setReload((n) => n + 1)
  }

  return (
    <div className="space-y-4">
      {settings === undefined && <Spinner />}
      {settings === null && <ErrorAlert message="No se pudo leer la configuración." />}
      {settings && (
        <div className={cn('rounded-xl p-3 text-sm', settings.enabled ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>
          <p className="font-semibold">{settings.enabled ? 'Activada' : 'Desactivada'} · a los {settings.days} días</p>
          <p className="mt-1">
            Todos los días a las 00:15 (hora de Bolivia) el servidor confirma las ventas <b>pendientes</b> con {settings.days} días o más,
            que tienen las 2 fotos, cuyo participante sigue aprobado y cuyos equipos están en regla. Las ventas en auditoría siempre las decide Mainter.
          </p>
          <Link to="/admin/parametros" className="mt-1 inline-block font-semibold underline">
            Cambiar en Parámetros
          </Link>
        </div>
      )}

      {result && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{result}</p>}
      <ErrorAlert message={error} />
      {confirming ? (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3">
          <p className="text-sm">
            Se confirmarán ahora las ventas que ya cumplen las condiciones, y sus participantes recibirán los puntos y sellos. ¿Continuar?
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="py-2.5 text-sm" disabled={busy} onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button variant="secondary" className="py-2.5 text-sm" loading={busy} onClick={() => void run()}>
              Sí, ejecutar
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" disabled={!settings?.enabled} onClick={() => setConfirming(true)}>
          <Play className="size-4" aria-hidden />
          Ejecutar ahora
        </Button>
      )}

      <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Ventas pendientes</h2>
      {rows === undefined && <Spinner />}
      {rows === null && <ErrorAlert message="No se pudieron cargar las ventas pendientes." />}
      {rows && rows.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No hay ventas pendientes.</p>}
      <ul className="space-y-2">
        {rows?.map((r) => {
          const due = new Date(r.due_at).getTime() <= loadedAt
          return (
            <li key={r.sale_id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{r.full_name}</p>
                  <p className="text-xs text-slate-600">
                    {r.store_name} · {r.units} equipo{r.units === 1 ? '' : 's'} · registrada el {dateFmt.format(new Date(r.created_at))}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-1 text-xs text-slate-600">
                  <CalendarClock className="size-3.5" aria-hidden />
                  {dateFmt.format(new Date(r.due_at))}
                </span>
              </div>
              <p className={cn('mt-1 text-xs', r.blockers.length ? 'text-red-700' : due ? 'text-emerald-700' : 'text-slate-500')}>
                {r.blockers.length
                  ? `No se confirmará sola: ${r.blockers.map((b) => blockerLabels[b] ?? b).join(', ')}.`
                  : due
                    ? 'Cumple las condiciones: se confirmará en la próxima ejecución.'
                    : 'Se confirmará sola en esa fecha si nada cambia.'}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function RunsTab() {
  const [rows, setRows] = useState<Run[] | null | undefined>(undefined)
  useEffect(() => {
    void supabase
      ?.from('automation_runs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(100)
      .then(({ data, error }) => setRows(error ? null : data))
  }, [])

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Cada vez que un proceso automático corre (programado o a mano) queda anotado aquí.</p>
      {rows === undefined && <Spinner />}
      {rows === null && <ErrorAlert message="No se pudo cargar el historial." />}
      {rows && rows.length === 0 && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Todavía no corrió ningún proceso.</p>}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {rows?.map((r) => {
          const d = (r.details ?? {}) as Record<string, unknown>
          const skipped = d.skipped === 'desactivado'
          return (
            <li key={r.id} className="p-3">
              <p className="text-sm font-semibold">{jobLabels[r.job] ?? r.job}</p>
              <p className="text-xs text-slate-600">
                {dateTimeFmt.format(new Date(r.started_at))} · {r.trigger === 'manual' ? 'a mano' : 'programado'}
              </p>
              <p className={cn('text-xs', r.failed ? 'text-red-700' : 'text-slate-700')}>
                {skipped
                  ? 'No se ejecutó: está desactivado en Parámetros.'
                  : !r.finished_at
                    ? 'No terminó (revisar).'
                    : r.job === 'auto_confirm_sales'
                      ? `${r.affected} confirmada${r.affected === 1 ? '' : 's'}` +
                        (typeof d.skipped_with_blockers === 'number' && d.skipped_with_blockers > 0 ? ` · ${d.skipped_with_blockers} con impedimentos` : '') +
                        (r.failed ? ` · ${r.failed} con error` : '')
                      : `${r.affected} semana${r.affected === 1 ? '' : 's'} cerrada${r.affected === 1 ? '' : 's'}`}
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
