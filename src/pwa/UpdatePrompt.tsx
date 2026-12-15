import { RefreshCw, X } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'

/** Revisa cada hora si hay una versión nueva publicada. */
const UPDATE_CHECK_MS = 60 * 60 * 1000

/**
 * Registra el Service Worker y avisa al usuario cuando hay una versión nueva.
 * Al tocar "Actualizar" se activa la nueva versión y la app se recarga.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setInterval(() => {
        if (navigator.onLine) void registration.update()
      }, UPDATE_CHECK_MS)
    },
  })

  if (!needRefresh) return null

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 p-3 text-sm text-white shadow-lg"
    >
      <p className="flex-1">Hay una nueva versión de GREE Capacita.</p>
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-gree-orange px-3 py-2 font-medium"
      >
        <RefreshCw className="size-4" aria-hidden />
        Actualizar
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        className="rounded-lg p-2 text-slate-300"
        aria-label="Cerrar aviso"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  )
}
