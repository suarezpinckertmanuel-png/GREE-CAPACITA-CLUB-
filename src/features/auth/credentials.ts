/**
 * Ingreso con CI + contraseña sin proveedor de SMS ni correo.
 *
 * Supabase solo permite contraseña en cuentas con correo electrónico, así que cada CI se
 * convierte en un "correo interno" que nunca recibe mensajes. Para no guardar el CI en
 * texto plano en el sistema de cuentas, se usa una huella (SHA-256) del CI normalizado:
 *   CI 1234567  →  9f2c…(32 caracteres)@usuarios.gree-capacita.app
 * El usuario nunca lo ve: siempre escribe su CI.
 * IMPORTANTE: debe coincidir exactamente con supabase/functions/register/index.ts.
 */
export const AUTH_EMAIL_DOMAIN = 'usuarios.gree-capacita.app'

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 72

/** ci debe venir ya normalizado con normalizeCi(). */
export async function ciToAuthEmail(ci: string): Promise<string> {
  const data = new TextEncoder().encode(`gree-capacita:ci:${ci}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 32)}@${AUTH_EMAIL_DOMAIN}`
}

/** Devuelve un mensaje si la contraseña no cumple las reglas, o null si está bien. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Debe tener al menos ${PASSWORD_MIN} caracteres.`
  if (password.length > PASSWORD_MAX) return `Debe tener como máximo ${PASSWORD_MAX} caracteres.`
  if (!/[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(password) || !/\d/.test(password)) {
    return 'Debe tener al menos una letra y un número.'
  }
  return null
}
