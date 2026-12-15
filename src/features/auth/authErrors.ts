import { isAuthError } from '@supabase/supabase-js'

/** Traduce los errores de Supabase Auth a mensajes claros en español. */
export function authErrorMessage(error: unknown): string {
  if (!isAuthError(error)) {
    return 'No se pudo conectar con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.'
  }
  switch (error.code) {
    case 'otp_expired':
    case 'invalid_credentials':
      return 'El código es incorrecto o ya venció. Revísalo o pide uno nuevo.'
    case 'over_sms_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Pediste demasiados códigos. Espera unos minutos antes de intentarlo otra vez.'
    case 'phone_provider_disabled':
    case 'otp_disabled':
      return 'El ingreso por SMS todavía no está activado. Avisa a Mainter Proyectos.'
    case 'sms_send_failed':
      return 'No pudimos enviar el SMS a ese número. Revisa que sea correcto e inténtalo de nuevo.'
    case 'signup_disabled':
      return 'El registro de usuarios nuevos está cerrado en este momento.'
    case 'validation_failed':
      return 'El número de teléfono no es válido.'
    default:
      if (error.status === 429) {
        return 'Demasiados intentos. Espera unos minutos antes de intentarlo otra vez.'
      }
      return 'Ocurrió un problema al iniciar sesión. Inténtalo de nuevo en unos minutos.'
  }
}
