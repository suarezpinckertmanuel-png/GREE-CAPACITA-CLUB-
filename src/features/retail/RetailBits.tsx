import { Camera, ImageOff, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Spinner } from '@/components/ui/Spinner'
import { cn } from '@/lib/utils'
import { compressImage } from '@/features/sales/photos'
import { retailLevelBadge, retailLevelLabels, retailPhotoUrl, type RetailRankingRow } from './types'

/** Etiqueta de nivel Retail (Bronze / Silver / Gold / Sin nivel). */
export function RetailLevelBadge({ level }: { level: string | null }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
        level ? retailLevelBadge[level] : 'bg-slate-100 text-slate-600',
      )}
    >
      {level ? retailLevelLabels[level] : 'Sin nivel'}
    </span>
  )
}

/** Selector de foto: toma o elige una imagen y la comprime en el teléfono. */
export function PhotoPicker({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: Blob | null
  onChange: (b: Blob | null) => void
  disabled?: boolean
}) {
  const [error, setError] = useState(false)
  const preview = useMemo(() => (value ? URL.createObjectURL(value) : null), [value])
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview)
  }, [preview])

  return (
    <div>
      <p className="text-sm font-medium text-slate-700">{label}</p>
      {preview ? (
        <div className="relative mt-1.5 overflow-hidden rounded-xl border border-slate-200">
          <img src={preview} alt="Foto seleccionada" className="max-h-56 w-full object-cover" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-white/90 text-slate-700"
            aria-label="Quitar foto"
            disabled={disabled}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="mt-1.5 flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-5 text-sm font-semibold text-slate-600"
        >
          <Camera className="size-5" aria-hidden />
          Tomar o elegir foto
        </label>
      )}
      <input
        id={id}
        aria-label={label}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        disabled={disabled}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            setError(false)
            onChange(await compressImage(f))
          } catch {
            setError(true)
          }
        }}
      />
      {error && <p className="mt-1.5 text-xs text-red-600">No se pudo leer la imagen. Intenta con otra foto.</p>}
    </div>
  )
}

/** Muestra una foto privada Retail con enlace temporal. */
export function RetailPhoto({ path }: { path: string | null }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!path) return
    let active = true
    void retailPhotoUrl(path).then((u) => {
      if (active) setUrl(u)
    })
    return () => {
      active = false
    }
  }, [path])
  if (!path)
    return (
      <p className="flex items-center gap-2 text-xs text-slate-500">
        <ImageOff className="size-4" aria-hidden />
        Sin foto
      </p>
    )
  if (url === undefined) return <Spinner label="Cargando foto…" />
  if (!url) return <p className="text-xs text-slate-500">Foto no disponible</p>
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200">
      <img src={url} alt="Foto de respaldo" className="max-h-48 w-full object-cover" />
    </a>
  )
}

/** Tabla del ranking Retail de tiendas. */
export function RetailRankingList({ rows }: { rows: RetailRankingRow[] }) {
  if (rows.length === 0)
    return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Todavía no hay tiendas con inventario en el período.</p>
  return (
    <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {rows.map((r) => (
        <li key={r.store_id} className={cn('flex items-center gap-3 px-3 py-2.5', r.is_mine && 'bg-gree-orange/5')}>
          <span className="w-6 shrink-0 text-center text-sm font-bold text-slate-500 tabular-nums">{r.rank_position}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">
              {r.store_name}
              {r.is_mine && <span className="ml-1 text-xs font-semibold text-gree-orange">(tu tienda)</span>}
            </span>
            <span className="block text-[11px] text-slate-500">
              {r.city} · {r.units_confirmed} de {r.units_loaded} equipos confirmados
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-bold tabular-nums">{String(r.pct).replace('.', ',')}%</span>
            <RetailLevelBadge level={r.level} />
          </span>
        </li>
      ))}
    </ol>
  )
}
