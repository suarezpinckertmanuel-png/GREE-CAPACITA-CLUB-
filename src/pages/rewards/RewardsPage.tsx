import { ArrowLeft, Gift, ImageOff, Minus, Plus, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { ledgerDateFmt, pointsFmt, type UserLevel } from '@/features/points/types'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { usePermission } from '@/features/profile/usePermission'
import {
  MAX_QUANTITY,
  redeemErrorMessage,
  redemptionBadge,
  redemptionStatusHelp,
  redemptionStatusLabels,
  rewardImageUrl,
  unavailableReason,
  type Redemption,
  type RedemptionEvent,
  type Reward,
} from '@/features/rewards/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type Tab = 'catalogo' | 'canjes'
type RedemptionWithEvents = Redemption & { redemption_events: RedemptionEvent[] }

/** Premios: catálogo para canjear puntos y "Mis canjes" con su estado. */
export function RewardsPage() {
  const { profile } = useMyProfile()
  const canView = usePermission('rewards.view')
  const canRedeem = usePermission('redemptions.request')
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('ver') === 'canjes' ? 'canjes' : 'catalogo'
  const [reload, setReload] = useState(0)
  // Saldo leído del servidor (se vuelve a leer después de cada canje).
  const [balance, setBalance] = useState<number | null>(null)
  useEffect(() => {
    if (!supabase || !profile) return
    let active = true
    void supabase
      .from('user_balances')
      .select('points')
      .eq('user_id', profile.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (active && !error) setBalance(Number(data?.points ?? 0))
      })
    return () => {
      active = false
    }
  }, [profile, reload])
  const points = balance

  if (!profile || canView === null) return <Spinner />
  if (!canView)
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">Premios</h1>
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          Tu tipo de usuario todavía no tiene acceso al catálogo de premios. Mainter lo habilitará más adelante.
        </p>
      </div>
    )

  return (
    <div className="space-y-5">
      <div>
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
          <ArrowLeft className="size-4" aria-hidden />
          Inicio
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Premios</h1>
        <p className="text-sm text-slate-600">
          Tus puntos:{' '}
          <strong className="text-gree-blue tabular-nums">{points === null ? '…' : pointsFmt.format(points)}</strong>.
          Los puntos no son dinero: solo se canjean por premios.
        </p>
      </div>

      <div className="flex gap-2" role="tablist">
        {(
          [
            ['catalogo', 'Catálogo'],
            ['canjes', 'Mis canjes'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setParams(key === 'canjes' ? { ver: 'canjes' } : {}, { replace: true })}
            className={cn(
              'flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold',
              tab === key ? 'bg-gree-blue text-white' : 'bg-slate-100 text-slate-700',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'catalogo' ? (
        <Catalog
          points={points}
          level={profile.level}
          canRedeem={canRedeem === true}
          onRedeemed={() => {
            setReload((n) => n + 1)
            setParams({ ver: 'canjes' }, { replace: true })
          }}
        />
      ) : (
        <MyRedemptions userId={profile.id} reload={reload} onChanged={() => setReload((n) => n + 1)} />
      )}
    </div>
  )
}

function Catalog({
  points,
  level,
  canRedeem,
  onRedeemed,
}: {
  points: number | null
  level: UserLevel
  canRedeem: boolean
  onRedeemed: () => void
}) {
  const [items, setItems] = useState<Reward[] | null | undefined>(undefined)
  const [selected, setSelected] = useState<Reward | null>(null)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('reward_catalog')
      .select('*')
      .eq('is_active', true)
      .order('sort_order')
      .order('points_cost')
      .then(({ data, error }) => {
        if (active) setItems(error ? null : data)
      })
    return () => {
      active = false
    }
  }, [])

  if (items === undefined) return <Spinner />
  if (items === null) return <ErrorAlert message="No se pudo cargar el catálogo." />
  if (items.length === 0)
    return (
      <div className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
        <Gift className="mx-auto mb-2 size-8 text-slate-400" aria-hidden />
        Mainter todavía no cargó premios en el catálogo. ¡Sigue sumando puntos!
      </div>
    )

  return (
    <>
      {selected && (
        <RedeemPanel
          reward={selected}
          points={points ?? 0}
          onClose={() => setSelected(null)}
          onDone={() => {
            setSelected(null)
            onRedeemed()
          }}
        />
      )}
      <ul className="grid grid-cols-2 gap-3">
        {items.map((r) => {
          const reason = unavailableReason(r, level)
          const missing = points !== null ? Number(r.points_cost) - points : 0
          const img = rewardImageUrl(r.image_path)
          return (
            <li key={r.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200">
              <div className="grid aspect-square place-items-center bg-slate-50">
                {img ? (
                  <img src={img} alt={r.name} loading="lazy" className="size-full object-contain" />
                ) : (
                  <ImageOff className="size-8 text-slate-300" aria-hidden />
                )}
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3">
                {r.category && <p className="text-[11px] tracking-wide text-slate-500 uppercase">{r.category}</p>}
                <p className="text-sm leading-tight font-semibold">{r.name}</p>
                <p className="text-base font-bold text-gree-blue tabular-nums">{pointsFmt.format(Number(r.points_cost))} pts</p>
                {r.stock !== null && r.stock > 0 && <p className="text-[11px] text-slate-500">Quedan {r.stock}</p>}
                <div className="mt-auto pt-2">
                  {reason ? (
                    <p className="text-xs font-medium text-slate-500">{reason}</p>
                  ) : missing > 0 ? (
                    <p className="text-xs font-medium text-slate-500">Te faltan {pointsFmt.format(missing)} pts</p>
                  ) : canRedeem ? (
                    <Button className="py-2 text-sm" onClick={() => setSelected(r)}>
                      Canjear
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function RedeemPanel({
  reward,
  points,
  onClose,
  onDone,
}: {
  reward: Reward
  points: number
  onClose: () => void
  onDone: () => void
}) {
  const cost = Number(reward.points_cost)
  const maxQty = Math.max(
    1,
    Math.min(
      MAX_QUANTITY,
      Math.floor(points / cost),
      reward.stock ?? MAX_QUANTITY,
      reward.max_per_user ?? MAX_QUANTITY,
    ),
  )
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const total = cost * qty

  async function confirm() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('request_redemption', {
      p_reward_id: reward.id,
      p_quantity: qty,
      p_note: note.trim() || undefined,
    })
    setBusy(false)
    if (err) setError(redeemErrorMessage(err.hint))
    else onDone()
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="redeem-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center"
    >
      <div className="w-full max-w-md space-y-4 rounded-t-2xl bg-white p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-slate-500">Confirmar canje</p>
            <h2 id="redeem-title" className="text-lg font-semibold">
              {reward.name}
            </h2>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="rounded-lg p-1 text-slate-500" disabled={busy}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {reward.description && <p className="text-sm text-slate-600">{reward.description}</p>}

        <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3">
          <span className="text-sm font-medium">Cantidad</span>
          <div className="flex items-center gap-3">
            <button
              className="grid size-9 place-items-center rounded-lg border border-slate-300 disabled:opacity-40"
              aria-label="Menos"
              disabled={qty <= 1 || busy}
              onClick={() => setQty((q) => q - 1)}
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <span className="w-6 text-center font-semibold tabular-nums" aria-live="polite">
              {qty}
            </span>
            <button
              className="grid size-9 place-items-center rounded-lg border border-slate-300 disabled:opacity-40"
              aria-label="Más"
              disabled={qty >= maxQty || busy}
              onClick={() => setQty((q) => q + 1)}
            >
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">Se descuentan</dt>
            <dd className="font-semibold tabular-nums">{pointsFmt.format(total)} pts</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Te quedan</dt>
            <dd className="font-semibold tabular-nums">{pointsFmt.format(Math.max(0, points - total))} pts</dd>
          </div>
        </dl>

        <Field id="redeem-note" label="Nota para Mainter (opcional)" help="Por ejemplo: talla, color o ciudad de entrega.">
          <input id="redeem-note" className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <ErrorAlert message={error} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Volver
          </Button>
          <Button loading={busy} disabled={total > points} onClick={() => void confirm()}>
            Confirmar canje
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          Los puntos se descuentan ahora. Si Mainter rechaza el canje, te los devolvemos.
        </p>
      </div>
    </div>,
    document.body,
  )
}

function MyRedemptions({ userId, reload, onChanged }: { userId: string; reload: number; onChanged: () => void }) {
  const [items, setItems] = useState<RedemptionWithEvents[] | null | undefined>(undefined)

  const load = useCallback(async () => {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('redemptions')
      .select('*, redemption_events(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(100)
    return error ? null : (data as RedemptionWithEvents[])
  }, [userId])

  useEffect(() => {
    let active = true
    void load().then((d) => {
      if (active) setItems(d)
    })
    return () => {
      active = false
    }
  }, [load, reload])

  if (items === undefined) return <Spinner />
  if (items === null) return <ErrorAlert message="No se pudieron cargar tus canjes." />
  if (items.length === 0)
    return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Todavía no hiciste canjes.</p>

  return (
    <ul className="space-y-3">
      {items.map((r) => (
        <RedemptionCard key={r.id} item={r} onChanged={onChanged} />
      ))}
    </ul>
  )
}

function RedemptionCard({ item, onChanged }: { item: RedemptionWithEvents; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const events = [...item.redemption_events].sort((a, b) => a.seq - b.seq)

  async function cancel() {
    if (!supabase) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('cancel_redemption', { p_redemption_id: item.id })
    setBusy(false)
    if (err) setError(redeemErrorMessage(err.hint))
    else onChanged()
  }

  return (
    <li className="space-y-2 rounded-xl border border-slate-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {item.quantity > 1 && `${item.quantity} × `}
            {item.reward_name}
          </p>
          <p className="text-xs text-slate-500">
            {ledgerDateFmt.format(new Date(item.created_at))} · {pointsFmt.format(Number(item.points_total))} pts
          </p>
        </div>
        <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-xs font-medium', redemptionBadge[item.status])}>
          {redemptionStatusLabels[item.status]}
        </span>
      </div>
      <p className="text-sm text-slate-600">{redemptionStatusHelp[item.status]}</p>
      {item.status_reason && (item.status === 'rechazado' || item.status === 'preparado') && (
        <p className="rounded-lg bg-slate-50 p-2 text-sm text-slate-700">
          <span className="font-medium">Mainter: </span>
          {item.status_reason}
        </p>
      )}
      {events.length > 1 && (
        <ol className="space-y-0.5 border-l-2 border-slate-100 pl-3 text-xs text-slate-500">
          {events.map((e) => (
            <li key={e.id}>
              {redemptionStatusLabels[e.status]} · {ledgerDateFmt.format(new Date(e.created_at))}
            </li>
          ))}
        </ol>
      )}
      {item.status === 'solicitado' &&
        (confirming ? (
          <div className="space-y-2 rounded-lg bg-amber-50 p-3">
            <p className="text-sm">¿Cancelar este canje? Te devolvemos los {pointsFmt.format(Number(item.points_total))} puntos.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="py-2 text-sm" disabled={busy} onClick={() => setConfirming(false)}>
                No
              </Button>
              <Button variant="danger" className="py-2 text-sm" loading={busy} onClick={() => void cancel()}>
                Sí, cancelar
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="outline" className="py-2 text-sm" onClick={() => setConfirming(true)}>
            Cancelar canje
          </Button>
        ))}
      <ErrorAlert message={error} />
    </li>
  )
}
