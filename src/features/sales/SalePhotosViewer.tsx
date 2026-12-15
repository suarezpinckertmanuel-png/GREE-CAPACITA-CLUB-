import { ImageOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Spinner } from '@/components/ui/Spinner'
import { signedPhotoUrls } from './photos'
import { photoKindLabels, type PhotoKind, type SalePhoto } from './types'

/** Muestra las fotos privadas de una venta con enlaces temporales. */
export function SalePhotosViewer({ photos }: { photos: Pick<SalePhoto, 'id' | 'kind' | 'storage_path'>[] }) {
  const [urls, setUrls] = useState<Record<string, string> | null>(null)

  useEffect(() => {
    let active = true
    void signedPhotoUrls(photos.map((p) => p.storage_path)).then((u) => {
      if (active) setUrls(u)
    })
    return () => {
      active = false
    }
  }, [photos])

  if (photos.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500">
        <ImageOff className="size-4" aria-hidden />
        Sin fotografías
      </p>
    )
  }
  if (!urls) return <Spinner label="Cargando fotos…" />

  return (
    <div className="grid grid-cols-3 gap-2">
      {photos.map((p) => (
        <a
          key={p.id}
          href={urls[p.storage_path]}
          target="_blank"
          rel="noreferrer"
          className="block overflow-hidden rounded-lg border border-slate-200"
        >
          {urls[p.storage_path] ? (
            <img src={urls[p.storage_path]} alt={photoKindLabels[p.kind as PhotoKind]} className="aspect-square w-full object-cover" />
          ) : (
            <span className="grid aspect-square place-items-center text-xs text-slate-400">No disponible</span>
          )}
          <span className="block truncate px-1.5 py-1 text-[11px] text-slate-600">
            {photoKindLabels[p.kind as PhotoKind] ?? p.kind}
          </span>
        </a>
      ))}
    </div>
  )
}
