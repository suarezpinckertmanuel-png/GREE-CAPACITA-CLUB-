import type { Database } from '@/types/database'

export type Sale = Database['public']['Tables']['sales']['Row']
export type SaleItem = Database['public']['Tables']['sale_items']['Row']
export type SalePhoto = Database['public']['Tables']['sale_photos']['Row']
export type SaleStatus = Database['public']['Enums']['sale_status']
export type PhotoKind = 'etiqueta' | 'comprobante'

export const SALE_PHOTOS_BUCKET = 'sale-photos'

export const saleStatusLabels: Record<SaleStatus, string> = {
  pendiente: 'Pendiente',
  en_auditoria: 'En auditoría',
  confirmado: 'Confirmada',
  rechazado: 'Rechazada',
}

export const saleStatusHelp: Record<SaleStatus, string> = {
  pendiente: 'Mainter la revisará. Si no hay observaciones, puede confirmarse automáticamente después de 30 días.',
  en_auditoria: 'Mainter revisará los datos y las fotos antes de confirmarla.',
  confirmado: 'Venta confirmada.',
  rechazado: 'La venta no fue aceptada.',
}

export const saleBadge: Record<SaleStatus, string> = {
  pendiente: 'bg-amber-100 text-amber-800',
  en_auditoria: 'bg-sky-100 text-sky-800',
  confirmado: 'bg-emerald-100 text-emerald-800',
  rechazado: 'bg-red-100 text-red-800',
}

export const auditReasonLabels: Record<string, string> = {
  aleatoria: 'Selección al azar',
  sin_fotos: 'Faltan fotos',
  volumen: '10 o más equipos',
  manual: 'Enviada por Mainter',
}

export const photoKindLabels: Record<PhotoKind, string> = {
  etiqueta: 'Etiqueta del equipo',
  comprobante: 'Nota / factura',
}

/** Mensajes para los errores del servidor (hint de submit_sale). */
export function submitErrorMessage(hint: string | undefined, serial: string | undefined): string {
  const s = serial ? ` (${serial})` : ''
  const messages: Record<string, string> = {
    no_permission: 'Tu tipo de usuario no puede registrar ventas, o tu cuenta no está aprobada.',
    invalid_store: 'Elige una tienda válida.',
    invalid_date: 'La fecha no es válida (no puede ser futura).',
    too_old: 'La fecha de la venta es demasiado antigua.',
    no_items: 'Agrega al menos un número de serie.',
    too_many_items: 'Hay demasiados equipos en una sola venta.',
    duplicate_in_sale: `Un número de serie está repetido${s}.`,
    serial_not_found: `Ese número de serie no está en el inventario${s}.`,
    serial_other_store: `Ese número de serie pertenece a otra tienda${s}.`,
    serial_used: `Ese número de serie ya fue registrado en otra venta${s}.`,
    serial_blocked: `Ese número de serie está bloqueado. Consulta con Mainter${s}.`,
    customer_required: 'Completa los datos del cliente.',
    invalid_customer: 'Revisa los datos del cliente.',
    invalid_photo: 'Una foto no se pudo validar. Quítala y vuelve a subirla.',
    too_many_photos: 'Hay demasiadas fotos (máximo 6).',
  }
  return messages[hint ?? ''] ?? 'No se pudo registrar la venta. Revisa tu conexión e inténtalo de nuevo.'
}

/** Fecha de hoy en Bolivia (AAAA-MM-DD). */
export function todayInBolivia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date())
}

export const saleDateFmt = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeZone: 'UTC' })
