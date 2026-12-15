import { supabase } from '@/lib/supabase'
import { SALE_PHOTOS_BUCKET } from './types'

const MAX_SIDE = 1600
const QUALITY = 0.82

/**
 * Reduce la foto en el propio teléfono (máx. 1600 px, JPG) antes de subirla:
 * ahorra datos móviles y cumple el límite de 5 MB del servidor.
 */
export async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('not_image')
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no_canvas')
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
  if (!blob) throw new Error('encode_failed')
  return blob
}

/** Sube la foto a la carpeta privada del usuario. Devuelve la ruta guardada. */
export async function uploadSalePhoto(userId: string, blob: Blob): Promise<string> {
  if (!supabase) throw new Error('no_client')
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(SALE_PHOTOS_BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg', upsert: false })
  if (error) throw error
  return path
}

/** Enlaces temporales (10 minutos) para ver fotos privadas. */
export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (!supabase || paths.length === 0) return {}
  const { data, error } = await supabase.storage.from(SALE_PHOTOS_BUCKET).createSignedUrls(paths, 600)
  if (error || !data) return {}
  const out: Record<string, string> = {}
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  return out
}
