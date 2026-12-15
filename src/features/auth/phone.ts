/**
 * Números de celular de Bolivia: 8 dígitos que empiezan con 6 o 7.
 * Se guardan en formato internacional E.164: +591XXXXXXXX.
 */
export const BOLIVIA_PREFIX = '+591'

export function cleanLocalNumber(input: string): string {
  let digits = input.replace(/\D/g, '')
  // Si pegaron el número con el código de país, se quita.
  if (digits.length === 11 && digits.startsWith('591')) digits = digits.slice(3)
  return digits.slice(0, 8)
}

export function isValidBolivianMobile(local: string): boolean {
  return /^[67]\d{7}$/.test(local)
}

export function toE164(local: string): string {
  return `${BOLIVIA_PREFIX}${local}`
}

/** +59171234567 → +591 7123 4567 */
export function formatPhone(e164: string): string {
  const m = /^\+591(\d{4})(\d{4})$/.exec(e164)
  return m ? `${BOLIVIA_PREFIX} ${m[1]} ${m[2]}` : e164
}
