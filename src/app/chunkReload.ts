const RELOAD_FLAG = 'gc.chunkReloadAt'

/**
 * Si una pantalla no se pudo descargar: puede ser falta de internet o que se
 * publicó una versión nueva mientras la app estaba abierta. En el segundo caso
 * recargamos una sola vez (como máximo cada 30 s) para traer la versión nueva.
 */
export function shouldAutoReload() {
  if (!navigator.onLine) return false
  try {
    const last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? 0)
    if (Date.now() - last < 30_000) return false
    sessionStorage.setItem(RELOAD_FLAG, String(Date.now()))
    return true
  } catch {
    return false
  }
}
