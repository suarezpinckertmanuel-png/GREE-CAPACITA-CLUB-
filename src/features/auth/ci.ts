/**
 * Carnet de identidad (CI) boliviano como nombre de usuario.
 *
 * SUPUESTO (a confirmar con Mainter): el usuario se identifica con el NÚMERO del CI y,
 * si lo tiene, su COMPLEMENTO (ej. 1234567-1B). La extensión del departamento (LP, CB,
 * SC…) se acepta al escribir pero se ignora, para que la persona no tenga que
 * recordar cómo la puso al registrarse.
 *
 * Ejemplos que se consideran iguales: "1234567", "1.234.567", "1234567 LP".
 * Con complemento: "1234567-1B", "1234567 - 1b LP".
 */
const EXTENSIONS = ['LP', 'CB', 'SC', 'OR', 'PT', 'CH', 'TJ', 'BE', 'BN', 'PD', 'PA']
const extRe = new RegExp(`(${EXTENSIONS.join('|')})$`)

/** Devuelve el CI normalizado ("1234567" o "1234567-1B"), o null si no es válido. */
export function normalizeCi(input: string): string | null {
  let s = input.toUpperCase().replace(/[\s.]/g, '')
  s = s.replace(extRe, '')
  const m = /^(\d{5,10})(?:-([0-9A-Z]{1,3}))?$/.exec(s)
  if (!m) return null
  return m[2] ? `${m[1]}-${m[2]}` : m[1]
}
