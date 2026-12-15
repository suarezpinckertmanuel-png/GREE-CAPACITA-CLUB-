import type { Database } from '@/types/database'

export type Profile = Database['public']['Tables']['profiles']['Row']
export type ApprovalStatus = Database['public']['Enums']['approval_status']
export type Role = Database['public']['Tables']['roles']['Row']
export type Store = Database['public']['Tables']['stores']['Row']

export const statusLabels: Record<ApprovalStatus, string> = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  suspendido: 'Suspendido',
  rechazado: 'Rechazado',
}

/** Ciudades sugeridas (se puede escribir otra). */
export const BOLIVIA_CITIES = [
  'La Paz',
  'El Alto',
  'Cochabamba',
  'Santa Cruz',
  'Oruro',
  'Potosí',
  'Sucre',
  'Tarija',
  'Trinidad',
  'Cobija',
]
