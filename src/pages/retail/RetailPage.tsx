import { ArrowLeft, CalendarCheck, CheckCircle2, Clock, Presentation } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { useAuth } from '@/features/auth/useAuth'
import { ledgerDateFmt } from '@/features/points/types'
import { usePermission } from '@/features/profile/usePermission'
import { PhotoPicker, RetailLevelBadge, RetailRankingList } from '@/features/retail/RetailBits'
import {
  retailErrorMessage,
  retailLevelLabels,
  retailStatusBadge,
  retailStatusLabels,
  uploadRetailPhoto,
  type RetailCheckin,
  type RetailDemo,
  type RetailRankingRow,
  type StoreSummary,
} from '@/features/retail/types'
import { saleDateFmt, todayInBolivia } from '@/features/sales/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Tab = 'tienda' | 'actividad' | 'ranking'

/** Retail: nivel de la tienda, check-in de exhibición, demos y ranking de tiendas. */
export function RetailPage() {
  const canCheckin = usePermission('retail.checkin')
  const canDemo = usePermission('retail.demo')
  const [tab, setTab] = useState<Tab>('tienda')
  const [reload, setReload] = useState(0)
  const refresh = useCallback(() => setReload((n) => n + 1), [])

  if (canCheckin === null || canDemo === null) return <Spinner />
  const allowed = canCheckin || canDemo

  return (
    <div className="space-y-5">
      <div>
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
          <ArrowLeft className="size-4" aria-hidden />
          Inicio
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Retail</h1>
        <p className="text-sm text-slate-600">Check-in de exhibición, demos y nivel de tu tienda.</p>
      </div>
      {!allowed ? (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Tu tipo de usuario no usa las funciones Retail.</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2" role="tablist">
            {(
              [
                ['tienda', 'Mi tienda'],
                ['actividad', 'Actividad'],
                ['ranking', 'Ranking'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  'rounded-xl px-2 py-2.5 text-sm font-semibold',
                  tab === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'tienda' && <MyStores reload={reload} onChanged={refresh} canCheckin={canCheckin} canDemo={canDemo} />}
          {tab === 'actividad' && <MyActivity reload={reload} />}
          {tab === 'ranking' && <StoresRanking />}
        </>
      )}
    </div>
  )
}

function MyStores({
  reload,
  onChanged,
  canCheckin,
  canDemo,
}: {
  reload: number
  onChanged: () => void
  canCheckin: boolean
  canDemo: boolean
}) {
  const [stores, setStores] = useState<StoreSummary[] | null | undefined>(undefined)
  const [form, setForm] = useState<{ kind: 'checkin' | 'demo'; store: StoreSummary } | null>(null)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('retail_store_summary').then(({ data, error }) => {
      if (active) setStores(error ? null : data)
    })
    return () => {
      active = false
    }
  }, [reload])

  if (stores === undefined) return <Spinner />
  if (stores === null) return <ErrorAlert message="No se pudo cargar tu tienda." />
  if (stores.length === 0)
    return (
      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
        Todavía no estás vinculado a una tienda. Pide a Mainter Proyectos que te vincule.
      </p>
    )

  return (
    <div className="space-y-4">
      {done && (
        <p className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" role="status">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          {done}
        </p>
      )}
      {form ? (
        form.kind === 'checkin' ? (
          <CheckinForm
            store={form.store}
            onCancel={() => setForm(null)}
            onDone={() => {
              setForm(null)
              setDone('Check-in enviado. Mainter lo revisará y, al confirmarlo, sumarás los puntos.')
              onChanged()
            }}
          />
        ) : (
          <DemoForm
            store={form.store}
            onCancel={() => setForm(null)}
            onDone={() => {
              setForm(null)
              setDone('Demo registrada. Mainter la revisará y, al confirmarla, sumarás los puntos.')
              onChanged()
            }}
          />
        )
      ) : (
        stores.map((s) => (
          <StoreCard
            key={s.store_id}
            s={s}
            canCheckin={canCheckin}
            canDemo={canDemo}
            onCheckin={() => {
              setDone(null)
              setForm({ kind: 'checkin', store: s })
            }}
            onDemo={() => {
              setDone(null)
              setForm({ kind: 'demo', store: s })
            }}
          />
        ))
      )}
    </div>
  )
}

function StoreCard({
  s,
  canCheckin,
  canDemo,
  onCheckin,
  onDemo,
}: {
  s: StoreSummary
  canCheckin: boolean
  canDemo: boolean
  onCheckin: () => void
  onDemo: () => void
}) {
  const pct = s.next_level_units ? Math.min(100, Math.round((s.units_window / s.next_level_units) * 100)) : 100
  const demosLeft = Math.max(0, s.demo_max_per_week - s.demos_this_week)
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{s.store_name}</p>
          <p className="text-xs text-slate-500">{s.city}</p>
        </div>
        <RetailLevelBadge level={s.level} />
      </div>
      <div>
        <p className="text-sm">
          <strong className="tabular-nums">{s.units_window}</strong> equipos comprados en los últimos {s.window_days} días
        </p>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progreso al siguiente nivel Retail"
        >
          <div className="h-full rounded-full bg-gree-blue" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-slate-600">
          {s.next_level && s.next_level_units
            ? `Faltan ${s.next_level_units - s.units_window} para ${retailLevelLabels[s.next_level]}`
            : 'Nivel máximo alcanzado'}
        </p>
      </div>

      <div className="grid gap-2">
        {canCheckin &&
          (s.checkin_status ? (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm">
              {s.checkin_status === 'confirmado' ? (
                <CheckCircle2 className="size-4 text-emerald-600" aria-hidden />
              ) : (
                <Clock className="size-4 text-amber-600" aria-hidden />
              )}
              Check-in de esta semana: {s.checkin_status === 'confirmado' ? 'confirmado' : 'en revisión'}
            </p>
          ) : (
            <Button onClick={onCheckin}>
              <CalendarCheck className="size-5" aria-hidden />
              Hacer check-in de exhibición
            </Button>
          ))}
        {canDemo && (
          <>
            <Button variant="secondary" disabled={demosLeft === 0} onClick={onDemo}>
              <Presentation className="size-5" aria-hidden />
              Registrar demo
            </Button>
            <p className="text-center text-xs text-slate-500">
              Demos esta semana: {s.demos_this_week} de {s.demo_max_per_week}
            </p>
          </>
        )}
      </div>
    </section>
  )
}

function CheckinForm({ store, onCancel, onDone }: { store: StoreSummary; onCancel: () => void; onDone: () => void }) {
  const { user } = useAuth()
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !user || !photo) return
    setBusy(true)
    setError(null)
    try {
      const path = await uploadRetailPhoto(user.id, photo)
      const { error: err } = await supabase.rpc('submit_checkin', {
        p_store_id: store.store_id,
        p_photo_path: path,
        p_notes: notes.trim() || undefined,
      })
      if (err) throw err
      onDone()
    } catch (err) {
      setError(retailErrorMessage((err as { hint?: string }).hint))
    }
    setBusy(false)
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <div>
        <p className="font-semibold">Check-in de exhibición</p>
        <p className="text-xs text-slate-500">{store.store_name} · 1 por tienda por semana</p>
      </div>
      <PhotoPicker id="ci-photo" label="Foto de la exhibición (obligatoria)" value={photo} onChange={setPhoto} disabled={busy} />
      <Field id="ci-notes" label="Comentario (opcional)">
        <input id="ci-notes" className={inputClass} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy} disabled={!photo}>
          Enviar
        </Button>
      </div>
    </form>
  )
}

function DemoForm({ store, onCancel, onDone }: { store: StoreSummary; onCancel: () => void; onDone: () => void }) {
  const { user } = useAuth()
  const [date, setDate] = useState(todayInBolivia())
  const [customer, setCustomer] = useState('')
  const [notes, setNotes] = useState('')
  const [photo, setPhoto] = useState<Blob | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !user || !date) return
    setBusy(true)
    setError(null)
    try {
      const path = photo ? await uploadRetailPhoto(user.id, photo) : undefined
      const { error: err } = await supabase.rpc('submit_demo', {
        p_store_id: store.store_id,
        p_demo_date: date,
        p_customer_name: customer.trim() || undefined,
        p_notes: notes.trim() || undefined,
        p_photo_path: path,
      })
      if (err) throw err
      onDone()
    } catch (err) {
      setError(retailErrorMessage((err as { hint?: string }).hint))
    }
    setBusy(false)
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-xl border border-gree-blue/30 p-4">
      <div>
        <p className="font-semibold">Registrar demo</p>
        <p className="text-xs text-slate-500">{store.store_name} · máximo {store.demo_max_per_week} por semana</p>
      </div>
      <Field id="demo-date" label="Fecha de la demo">
        <input id="demo-date" type="date" className={inputClass} max={todayInBolivia()} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field id="demo-customer" label="Cliente (opcional)">
        <input id="demo-customer" className={inputClass} maxLength={160} value={customer} onChange={(e) => setCustomer(e.target.value)} />
      </Field>
      <Field id="demo-notes" label="Qué se mostró (opcional)">
        <input id="demo-notes" className={inputClass} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <PhotoPicker id="demo-photo" label="Foto (opcional)" value={photo} onChange={setPhoto} disabled={busy} />
      <ErrorAlert message={error} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy} disabled={!date}>
          Guardar demo
        </Button>
      </div>
      <p className="text-xs text-slate-500">Si la demo termina en una venta confirmada, Mainter la vinculará y sumarás puntos extra.</p>
    </form>
  )
}

type ActivityItem =
  | ({ kind: 'checkin' } & RetailCheckin & { stores: { name: string } | null })
  | ({ kind: 'demo' } & RetailDemo & { stores: { name: string } | null })

function MyActivity({ reload }: { reload: number }) {
  const { user } = useAuth()
  const [items, setItems] = useState<ActivityItem[] | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase || !user) return
    const sb = supabase
    let active = true
    void Promise.all([
      sb.from('retail_checkins').select('*, stores(name)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
      sb.from('retail_demos').select('*, stores(name)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    ]).then(([c, d]) => {
      if (!active) return
      if (c.error || d.error) return setItems(null)
      const all: ActivityItem[] = [
        ...(c.data as unknown as RetailCheckin[]).map((x) => ({ ...x, kind: 'checkin' as const }) as ActivityItem),
        ...(d.data as unknown as RetailDemo[]).map((x) => ({ ...x, kind: 'demo' as const }) as ActivityItem),
      ]
      setItems(all.sort((a, b) => b.created_at.localeCompare(a.created_at)))
    })
    return () => {
      active = false
    }
  }, [user, reload])

  if (items === undefined) return <Spinner />
  if (items === null) return <ErrorAlert message="No se pudo cargar tu actividad." />
  if (items.length === 0) return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Todavía no registraste check-ins ni demos.</p>

  return (
    <ul className="space-y-2">
      {items.map((a) => (
        <li key={`${a.kind}-${a.id}`} className="space-y-1 rounded-xl border border-slate-200 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {a.kind === 'checkin' ? 'Check-in de exhibición' : `Demo${a.customer_name ? ` · ${a.customer_name}` : ''}`}
              </p>
              <p className="text-xs text-slate-500">
                {a.stores?.name} ·{' '}
                {a.kind === 'demo' ? saleDateFmt.format(new Date(a.demo_date)) : ledgerDateFmt.format(new Date(a.created_at))}
              </p>
            </div>
            <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium', retailStatusBadge[a.status])}>
              {retailStatusLabels[a.status]}
            </span>
          </div>
          {a.status === 'confirmado' && (
            <p className="text-xs font-medium text-emerald-700">
              {a.kind === 'checkin' ? '+2 puntos' : a.sale_id ? '+3 puntos y +2 por venta confirmada' : '+3 puntos'}
            </p>
          )}
          {a.status === 'rechazado' && a.status_reason && <p className="text-xs text-slate-600">Motivo: {a.status_reason}</p>}
        </li>
      ))}
    </ul>
  )
}

function StoresRanking() {
  const [rows, setRows] = useState<RetailRankingRow[] | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase.rpc('retail_ranking').then(({ data, error }) => {
      if (active) setRows(error ? null : data)
    })
    return () => {
      active = false
    }
  }, [])
  if (rows === undefined) return <Spinner />
  if (rows === null) return <ErrorAlert message="No se pudo cargar el ranking." />
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        Porcentaje de equipos con venta confirmada sobre los equipos que recibió cada tienda en los últimos 90 días.
        Fórmula provisional, a confirmar por Mainter.
      </p>
      <RetailRankingList rows={rows} />
    </div>
  )
}
