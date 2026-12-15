import type { Database } from '@/types/database'

export type Product = Database['public']['Tables']['products']['Row']
export type Store = Database['public']['Tables']['stores']['Row']
export type InventoryItem = Database['public']['Tables']['inventory_items']['Row']
export type InventoryStatus = Database['public']['Enums']['inventory_status']
export type InventoryImport = Database['public']['Tables']['inventory_imports']['Row']

export const inventoryStatusLabels: Record<InventoryStatus, string> = {
  disponible: 'Disponible',
  vendido: 'Vendido',
  bloqueado: 'Bloqueado',
}

export const inventoryBadge: Record<InventoryStatus, string> = {
  disponible: 'bg-emerald-100 text-emerald-800',
  vendido: 'bg-slate-200 text-slate-700',
  bloqueado: 'bg-red-100 text-red-800',
}

/** Fila que se envía a admin_import_inventory. */
export type ImportRow = { serial: string; product_code: string; store_code: string }

export type ImportResult = {
  import_id: string
  rows_total: number
  rows_ok: number
  errors: { row: number; serial: string; error: string }[]
}

/** Mismas reglas que el servidor (private.normalize_serial y el check de la tabla). */
export function normalizeSerial(value: string): string {
  return value.replace(/\s/g, '').toUpperCase()
}
export const SERIAL_PATTERN = /^[A-Z0-9][A-Z0-9/._-]{3,49}$/
export const PRODUCT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._/-]{0,39}$/

export const importErrorsByHint: Record<string, string> = {
  not_admin: 'Solo Mainter puede cargar inventario.',
  invalid_format: 'El archivo no tiene el formato esperado.',
  empty: 'El archivo no tiene filas para importar.',
  too_many_rows: 'El archivo tiene demasiadas filas (máximo 5.000 por archivo). Divídelo en partes.',
}

export const btuFmt = new Intl.NumberFormat('es-BO')
