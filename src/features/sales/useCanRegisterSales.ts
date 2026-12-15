import { usePermission } from '@/features/profile/usePermission'

/**
 * Indica si el tipo de usuario tiene el permiso sales.register.
 * Solo sirve para mostrar u ocultar el botón: el servidor vuelve a validar.
 */
export function useCanRegisterSales(): boolean | null {
  return usePermission('sales.register')
}
