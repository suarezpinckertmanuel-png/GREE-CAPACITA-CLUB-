import { useEffect, useState } from 'react'
import { ErrorAlert } from '@/components/ui/Alert'
import { inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { AdminPageHeader } from '@/features/admin/AdminPageHeader'
import { shiftDate, todayLaPaz } from '@/features/admin/csv'
import { fetchAdminStats, fmtNum, type AdminStats } from '@/features/admin/stats'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Preset = 'mes' | '30' | 'anio' | 'todo' | 'otro'

function presetRange(p: Preset): [string | null, string | null] {
  const today = todayLaPaz()
  if (p === 'mes') return [today.slice(0, 8) + '01', today]
  if (p === '30') return [shiftDate(today, -29), today]
  if (p === 'anio') return [today.slice(0, 5) + '01-01', today]
  return [null, null]
}

const PRESETS: [Preset, string][] = [
  ['mes', 'Este mes'],
  ['30', 'Últimos 30 días'],
  ['anio', 'Este año'],
  ['todo', 'Todo'],
  ['otro', 'Elegir fechas'],
]

/** Panel Mainter: indicadores del programa por período. */
export function AdminStatsPage() {
  const [preset, setPreset] = useState<Preset>('mes')
  const [custom, setCustom] = useState<[string, string]>(() => [shiftDate(todayLaPaz(), -6), todayLaPaz()])
  const [stats, setStats] = useState<AdminStats | null | undefined>(undefined)
  const [roles, setRoles] = useState<Record<string, string>>({})

  const [from, to] = preset === 'otro' ? custom : presetRange(preset)
  const validCustom = preset !== 'otro' || (!!from && !!to && from <= to)

  useEffect(() => {
    if (!validCustom) return
    let active = true
    void fetchAdminStats(from, to).then((s) => active && setStats(s))
    return () => {
      active = false
    }
  }, [from, to, validCustom])

  useEffect(() => {
    void supabase
      ?.from('roles')
      .select('code, name')
      .then(({ data }) => setRoles(Object.fromEntries((data ?? []).map((r) => [r.code, r.name]))))
  }, [])

  return (
    <div className="space-y-5">
      <AdminPageHeader title="Estadísticas" subtitle="Indicadores del programa. Las cifras salen de la base de datos real." />

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="tablist" aria-label="Período">
        {PRESETS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={preset === key}
            onClick={() => {
              setStats(undefined)
              setPreset(key)
            }}
            className={cn(
              'shrink-0 rounded-full px-3.5 py-2 text-sm font-medium',
              preset === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {preset === 'otro' && (
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-slate-700">
            Desde
            <input type="date" className={inputClass} value={custom[0]} max={custom[1]} onChange={(e) => setCustom([e.target.value, custom[1]])} />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Hasta
            <input type="date" className={inputClass} value={custom[1]} min={custom[0]} onChange={(e) => setCustom([custom[0], e.target.value])} />
          </label>
          {!validCustom && <p className="col-span-2 text-xs text-red-600">La fecha "desde" debe ser anterior a "hasta".</p>}
        </div>
      )}

      {stats === undefined && validCustom && <Spinner />}
      {stats === null && <ErrorAlert message="No se pudieron cargar las estadísticas." />}
      {stats && <StatsView s={stats} roles={roles} />}
    </div>
  )
}

function Tile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-0.5 text-xl font-semibold text-slate-900 tabular-nums">{typeof value === 'number' ? fmtNum(value) : value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">{title}</h2>
      <div className="grid grid-cols-2 gap-2">{children}</div>
    </section>
  )
}

function StatsView({ s, roles }: { s: AdminStats; roles: Record<string, string> }) {
  const byRole = Object.entries(s.users.by_role)
  return (
    <div className="space-y-5">
      <Section title="Usuarios">
        <Tile label="Registrados (total)" value={s.users.total} />
        <Tile label="Aprobados (total)" value={s.users.aprobado} />
        <Tile label="Nuevos en el período" value={s.users.new_in_period} />
        <Tile
          label="Usuarios activos"
          value={s.active_users}
          hint={s.active_basis === 'last_30_days' ? 'últimos 30 días' : 'con actividad en el período'}
        />
        <Tile label="Pendientes de aprobar" value={s.users.pendiente} />
        <Tile label="Suspendidos / rechazados" value={`${fmtNum(s.users.suspendido)} / ${fmtNum(s.users.rechazado)}`} />
      </Section>
      {byRole.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
          {byRole.map(([code, n]) => (
            <li key={code} className="flex justify-between px-3 py-2">
              <span>{roles[code] ?? code}</span>
              <span className="font-semibold tabular-nums">{fmtNum(n)}</span>
            </li>
          ))}
        </ul>
      )}

      <Section title="Ventas">
        <Tile label="Ventas registradas" value={s.sales.registered} />
        <Tile label="Ventas confirmadas" value={s.sales.confirmado} />
        <Tile label="Equipos confirmados" value={s.sales.units_confirmed} />
        <Tile label="BTU confirmados" value={s.sales.btu_confirmed} />
        <Tile label="Pendientes / en auditoría" value={`${fmtNum(s.sales.pendiente)} / ${fmtNum(s.sales.en_auditoria)}`} />
        <Tile label="Rechazadas" value={s.sales.rechazado} />
      </Section>

      <Section title="Puntos y sellos">
        <Tile label="Puntos entregados" value={s.points.granted} />
        <Tile label="Puntos canjeados" value={s.points.redeemed} />
        <Tile label="Puntos descontados" value={s.points.deducted} hint="ajustes y correcciones" />
        <Tile label="Saldo total actual" value={s.points.balance_now} />
        <Tile label="Sellos entregados" value={s.stamps.granted} />
        <Tile label="Sellos acumulados" value={s.stamps.balance_now} />
      </Section>

      <Section title="Canjes">
        <Tile label="Canjes solicitados" value={s.redemptions.total} />
        <Tile label="Entregados" value={s.redemptions.entregado} />
        <Tile
          label="En curso"
          value={s.redemptions.solicitado + s.redemptions.aprobado + s.redemptions.preparado}
          hint="solicitados, aprobados o preparados"
        />
        <Tile label="Rechazados / cancelados" value={`${fmtNum(s.redemptions.rechazado)} / ${fmtNum(s.redemptions.cancelado)}`} />
      </Section>

      <Section title="Retail">
        <Tile label="Check-ins confirmados" value={s.retail.checkins_confirmed} />
        <Tile label="Demos confirmadas" value={s.retail.demos_confirmed} />
        <Tile label="Demos con venta" value={s.retail.demos_with_sale} />
      </Section>
    </div>
  )
}
