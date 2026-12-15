import { ArrowLeft, Camera, CheckCircle2, CircleAlert, LoaderCircle, Plus, ShieldCheck, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Field, inputClass } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import { useAuth } from '@/features/auth/useAuth'
import { btuFmt, normalizeSerial, SERIAL_PATTERN, type Store } from '@/features/inventory/types'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { compressImage, uploadSalePhoto } from '@/features/sales/photos'
import {
  auditReasonLabels,
  photoKindLabels,
  saleStatusHelp,
  saleStatusLabels,
  submitErrorMessage,
  todayInBolivia,
  type PhotoKind,
  type Sale,
} from '@/features/sales/types'
import { useCanRegisterSales } from '@/features/sales/useCanRegisterSales'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type CheckResult = 'checking' | 'ok' | 'not_found' | 'used' | 'blocked' | 'other_store' | 'error'
type SerialRow = { serial: string; result: CheckResult; product?: string; btu?: number }
type Photo = { key: string; kind: PhotoKind; preview: string; path: string | null; error: boolean }

const MAX_PHOTOS = 6
const checkMessages: Record<Exclude<CheckResult, 'ok' | 'checking'>, string> = {
  not_found: 'No está en el inventario',
  used: 'Ya fue registrado en otra venta',
  blocked: 'Bloqueado: consulta con Mainter',
  other_store: 'Pertenece a otra tienda',
  error: 'No se pudo verificar',
}

async function checkSerial(serial: string, storeId: string): Promise<Omit<SerialRow, 'serial'>> {
  if (!supabase) return { result: 'error' }
  const { data, error } = await supabase.rpc('check_serial', { p_serial: serial, p_store_id: storeId })
  const row = data?.[0]
  if (error || !row) return { result: 'error' }
  return {
    result: row.result as CheckResult,
    product: row.product_name ?? undefined,
    btu: row.product_btu ?? undefined,
  }
}

/** Registrar una venta: tienda, fecha, números de serie, fotos y cliente (opcional). */
export function RegisterSalePage() {
  const { user } = useAuth()
  const { profile } = useMyProfile()
  const canRegister = useCanRegisterSales()

  const [stores, setStores] = useState<Store[] | null>(null)
  const [storeId, setStoreId] = useState(profile?.primary_store_id ?? '')
  const [saleDate, setSaleDate] = useState(todayInBolivia())
  const [serialInput, setSerialInput] = useState('')
  const [serialError, setSerialError] = useState<string | null>(null)
  const [rows, setRows] = useState<SerialRow[]>([])
  const [photos, setPhotos] = useState<Photo[]>([])
  const [invoice, setInvoice] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Sale | null>(null)
  const storeRef = useRef(storeId)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void supabase
      .from('stores')
      .select('*')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        if (active) setStores(data ?? [])
      })
    return () => {
      active = false
    }
  }, [])

  // Si cambia la tienda, se vuelven a verificar todos los seriales.
  async function changeStore(id: string) {
    setStoreId(id)
    storeRef.current = id
    if (!id) return
    setRows((prev) => prev.map((r) => ({ serial: r.serial, result: 'checking' })))
    const current = rows.map((r) => r.serial)
    const results = await Promise.all(current.map((s) => checkSerial(s, id)))
    if (storeRef.current !== id) return
    setRows(current.map((s, i) => ({ serial: s, ...results[i] })))
  }

  async function addSerial() {
    const serial = normalizeSerial(serialInput)
    setSerialError(null)
    if (!storeId) return setSerialError('Primero elige la tienda.')
    if (!SERIAL_PATTERN.test(serial)) return setSerialError('Número de serie no válido (4 a 50 letras o números).')
    if (rows.some((r) => r.serial === serial)) return setSerialError('Ese número de serie ya está en la lista.')
    setSerialInput('')
    setRows((prev) => [...prev, { serial, result: 'checking' }])
    const res = await checkSerial(serial, storeId)
    setRows((prev) => prev.map((r) => (r.serial === serial ? { serial, ...res } : r)))
  }

  async function addPhotos(kind: PhotoKind, files: FileList | null) {
    if (!files || !user) return
    const list = Array.from(files).slice(0, MAX_PHOTOS - photos.length)
    for (const file of list) {
      const key = crypto.randomUUID()
      try {
        const blob = await compressImage(file)
        const preview = URL.createObjectURL(blob)
        setPhotos((prev) => [...prev, { key, kind, preview, path: null, error: false }])
        try {
          const path = await uploadSalePhoto(user.id, blob)
          setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, path } : p)))
        } catch {
          setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, error: true } : p)))
        }
      } catch {
        setError('Ese archivo no es una imagen válida.')
      }
    }
  }

  function removePhoto(key: string) {
    setPhotos((prev) => {
      const p = prev.find((x) => x.key === key)
      if (p) URL.revokeObjectURL(p.preview)
      return prev.filter((x) => x.key !== key)
    })
  }

  const allOk = rows.length > 0 && rows.every((r) => r.result === 'ok')
  const uploading = photos.some((p) => !p.path && !p.error)
  const totalBtu = rows.reduce((sum, r) => sum + (r.btu ?? 0), 0)
  const missingKinds = (['etiqueta', 'comprobante'] as PhotoKind[]).filter(
    (k) => !photos.some((p) => p.kind === k && p.path),
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!supabase || !allOk || uploading || busy) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('submit_sale', {
      p_store_id: storeId,
      p_sale_date: saleDate,
      p_serials: rows.map((r) => r.serial),
      p_invoice_number: invoice.trim() || undefined,
      p_customer_name: customerName.trim() || undefined,
      p_customer_phone: customerPhone.trim() || undefined,
      p_photos: photos.filter((p) => p.path).map((p) => ({ path: p.path, kind: p.kind })),
    })
    setBusy(false)
    if (err) {
      setError(submitErrorMessage(err.hint, err.details || undefined))
      if (err.details) {
        const s = err.details
        void checkSerial(s, storeId).then((res) =>
          setRows((prev) => prev.map((r) => (r.serial === s ? { serial: s, ...res } : r))),
        )
      }
      return
    }
    setDone(data)
  }

  if (canRegister === null || stores === null) return <Spinner />
  if (!canRegister) {
    return (
      <div className="space-y-4">
        <BackLink />
        <h1 className="text-2xl font-semibold tracking-tight">Registrar venta</h1>
        <ErrorAlert message="Tu tipo de usuario no puede registrar ventas, o tu cuenta todavía no está aprobada." />
      </div>
    )
  }
  if (done) return <SaleDone sale={done} />

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-6">
      <div>
        <BackLink />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Registrar venta</h1>
        <p className="text-sm text-slate-600">Cada equipo se valida con el inventario de la tienda.</p>
      </div>

      <section className="space-y-4">
        <Field id="sale-store" label="Tienda donde se vendió">
          <select id="sale-store" className={inputClass} value={storeId} onChange={(e) => void changeStore(e.target.value)}>
            <option value="">Elige la tienda</option>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.city}
              </option>
            ))}
          </select>
        </Field>
        <Field id="sale-date" label="Fecha de la venta">
          <input
            id="sale-date"
            type="date"
            className={inputClass}
            value={saleDate}
            max={todayInBolivia()}
            onChange={(e) => setSaleDate(e.target.value)}
          />
        </Field>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Equipos ({rows.length})</h2>
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="serial-input" className="text-sm font-medium text-slate-700">
              Número de serie
            </label>
            <input
              id="serial-input"
              className={cn(inputClass, 'font-mono uppercase')}
              value={serialInput}
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={60}
              placeholder="Como figura en la etiqueta"
              onChange={(e) => setSerialInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void addSerial()
                }
              }}
            />
          </div>
          <Button variant="secondary" className="w-auto px-4" onClick={() => void addSerial()} aria-label="Agregar equipo">
            <Plus className="size-5" aria-hidden />
            Agregar
          </Button>
        </div>
        {serialError && <p className="text-xs text-red-600">{serialError}</p>}
        <ul className="space-y-2">
          {rows.map((r) => (
            <li
              key={r.serial}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-3',
                r.result === 'ok' ? 'border-emerald-200 bg-emerald-50/50' : r.result === 'checking' ? 'border-slate-200' : 'border-red-200 bg-red-50/60',
              )}
            >
              {r.result === 'checking' ? (
                <LoaderCircle className="size-5 shrink-0 animate-spin text-slate-400" aria-hidden />
              ) : r.result === 'ok' ? (
                <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <CircleAlert className="size-5 shrink-0 text-red-600" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm font-semibold">{r.serial}</p>
                <p className={cn('text-xs', r.result === 'ok' ? 'text-slate-600' : 'text-red-700')}>
                  {r.result === 'ok'
                    ? `${r.product} · ${btuFmt.format(r.btu ?? 0)} BTU`
                    : r.result === 'checking'
                      ? 'Verificando…'
                      : checkMessages[r.result]}
                </p>
              </div>
              <button
                type="button"
                className="rounded-lg p-2 text-slate-500"
                aria-label={`Quitar ${r.serial}`}
                onClick={() => setRows((prev) => prev.filter((x) => x.serial !== r.serial))}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        {rows.length > 0 && (
          <p className="text-sm text-slate-600">
            Total: <strong>{rows.length}</strong> equipo{rows.length === 1 ? '' : 's'} · {btuFmt.format(totalBtu)} BTU
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Fotografías</h2>
        <p className="text-xs text-slate-500">
          Sube una foto de la etiqueta del equipo y una de la nota o factura. Sin fotos, la venta pasa a auditoría.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(['etiqueta', 'comprobante'] as PhotoKind[]).map((kind) => (
            <label
              key={kind}
              className={cn(
                'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed p-4 text-center text-sm',
                photos.length >= MAX_PHOTOS ? 'pointer-events-none opacity-50' : 'border-slate-300',
              )}
            >
              <Camera className="size-6 text-gree-blue" aria-hidden />
              <span className="font-medium">{photoKindLabels[kind]}</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label={`Foto: ${photoKindLabels[kind]}`}
                onChange={(e) => {
                  void addPhotos(kind, e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          ))}
        </div>
        {photos.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {photos.map((p) => (
              <div key={p.key} className="relative overflow-hidden rounded-lg border border-slate-200">
                <img src={p.preview} alt={photoKindLabels[p.kind]} className="aspect-square w-full object-cover" />
                <span className="block truncate px-1.5 py-1 text-[11px] text-slate-600">
                  {p.error ? 'Error al subir' : p.path ? photoKindLabels[p.kind] : 'Subiendo…'}
                </span>
                <button
                  type="button"
                  onClick={() => removePhoto(p.key)}
                  className="absolute top-1 right-1 rounded-full bg-white/90 p-1 text-slate-700"
                  aria-label="Quitar foto"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ))}
          </div>
        )}
        {rows.length > 0 && missingKinds.length > 0 && !uploading && (
          <p className="text-xs text-amber-700">
            Falta: {missingKinds.map((k) => photoKindLabels[k].toLowerCase()).join(' y ')}. La venta irá a auditoría.
          </p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Datos de la venta (opcional)</h2>
        <Field id="sale-invoice" label="Número de nota o factura">
          <input id="sale-invoice" className={inputClass} value={invoice} maxLength={60} onChange={(e) => setInvoice(e.target.value)} />
        </Field>
        <Field id="sale-customer" label="Nombre del cliente">
          <input
            id="sale-customer"
            className={inputClass}
            value={customerName}
            maxLength={160}
            autoComplete="off"
            onChange={(e) => setCustomerName(e.target.value)}
          />
        </Field>
        <Field id="sale-customer-phone" label="Celular del cliente">
          <input
            id="sale-customer-phone"
            className={inputClass}
            inputMode="tel"
            value={customerPhone}
            maxLength={30}
            autoComplete="off"
            onChange={(e) => setCustomerPhone(e.target.value)}
          />
        </Field>
      </section>

      <ErrorAlert message={error} />
      <Button type="submit" loading={busy} disabled={!allOk || uploading || !storeId}>
        <ShieldCheck className="size-5" aria-hidden />
        {uploading ? 'Esperando fotos…' : 'Registrar venta'}
      </Button>
      {!allOk && rows.length > 0 && (
        <p className="text-center text-xs text-slate-500">Quita o corrige los equipos marcados en rojo para continuar.</p>
      )}
    </form>
  )
}

function BackLink() {
  return (
    <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
      <ArrowLeft className="size-4" aria-hidden />
      Inicio
    </Link>
  )
}

function SaleDone({ sale }: { sale: Sale }) {
  return (
    <div className="space-y-6">
      <div>
        <CheckCircle2 className="size-10 text-emerald-600" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Venta registrada</h1>
        <p className="mt-1 text-sm text-slate-600">
          {sale.units} equipo{sale.units === 1 ? '' : 's'} · {btuFmt.format(sale.total_btu)} BTU
        </p>
      </div>
      <div className="rounded-xl border border-slate-200 p-4">
        <p className="text-sm text-slate-500">Estado</p>
        <p className="text-lg font-semibold">{saleStatusLabels[sale.status]}</p>
        <p className="mt-1 text-sm text-slate-600">{saleStatusHelp[sale.status]}</p>
        {sale.audit_reasons.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            Motivo: {sale.audit_reasons.map((r) => auditReasonLabels[r] ?? r).join(', ')}
          </p>
        )}
      </div>
      <p className="text-sm text-slate-600">
        Los puntos y sellos se acreditan cuando la venta queda confirmada.
      </p>
      <div className="space-y-2">
        <Link
          to="/ventas"
          className="flex w-full items-center justify-center rounded-xl bg-gree-blue px-4 py-3.5 font-semibold text-white"
        >
          Ver mis ventas
        </Link>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Registrar otra venta
        </Button>
      </div>
    </div>
  )
}
