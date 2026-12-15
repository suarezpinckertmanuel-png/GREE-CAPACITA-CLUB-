/**
 * Ingreso con celular + contraseña sin proveedor de SMS.
 *
 * Supabase solo permite contraseña sin SMS en cuentas con correo electrónico, así que
 * cada celular se convierte en un "correo interno" que nunca recibe mensajes:
 *   +59171234567  →  59171234567@usuarios.gree-capacita.app
 * El usuario nunca lo ve: siempre escribe su celular.
 * IMPORTANTE: debe coincidir con supabase/functions/register/index.ts.
 */
export const AUTH_EMAIL_DOMAIN = 'usuarios.gree-capacita.app'

export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 72

export function phoneToAuthEmail(e164: string): string {
  return `${e164.replace(/\D/g, '')}@${AUTH_EMAIL_DOMAIN}`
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
