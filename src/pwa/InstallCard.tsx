import { Download, Share, X } from 'lucide-react'
import { useState } from 'react'
import { useInstallPrompt } from './useInstallPrompt'

// Solo recuerda que el usuario cerró este aviso en este celular (preferencia
// visual). No guarda ningún dato del programa.
const DISMISS_KEY = 'gc.installCard.dismissedAt'
const DISMISS_DAYS = 14

function wasDismissedRecently() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

/** Tarjeta del inicio que invita a instalar la app. Se puede cerrar. */
export function InstallCard() {
  const { state, install } = useInstallPrompt()
  const [hidden, setHidden] = useState(wasDismissedRecently)

  if (hidden || (state !== 'available' && state !== 'ios')) return null

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      // Navegación privada: simplemente se oculta por ahora.
    }
    setHidden(true)
  }

  return (
    <section className="relative rounded-xl border border-gree-blue/20 bg-gree-blue/5 p-4 pr-11" aria-label="Instalar la app">
      <button
        type="button"
        onClick={dismiss}
        className="absolute top-2 right-2 rounded-lg p-2 text-slate-500 active:bg-slate-200"
        aria-label="Cerrar aviso de instalación"
      >
        <X className="size-4" aria-hidden />
      </button>
      <p className="font-semibold text-gree-blue">Instala la app en tu celular</p>
      {state === 'available' ? (
        <>
          <p className="mt-1 text-sm text-slate-600">Ábrela desde tu pantalla de inicio, como cualquier otra app.</p>
          <button
            type="button"
            onClick={() => void install()}
            className="mt-3 flex items-center gap-2 rounded-lg bg-gree-blue px-4 py-2.5 text-sm font-semibold text-white active:opacity-90"
          >
            <Download className="size-4" aria-hidden />
            Instalar
          </button>
        </>
      ) : (
        <p className="mt-1 flex items-start gap-2 text-sm text-slate-600">
          <Share className="mt-0.5 size-4 shrink-0 text-gree-blue" aria-hidden />
          <span>
            En Safari toca <strong>Compartir</strong> y luego <strong>Añadir a pantalla de inicio</strong>.
          </span>
        </p>
      )}
    </section>
  )
}
