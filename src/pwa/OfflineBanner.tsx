import { WifiOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'

function subscribe(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}

/** Aviso fijo cuando el celular se queda sin internet. */
export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
  if (online) return null
  return (
    <div
      role="status"
      className="sticky top-0 z-30 flex items-center gap-2 bg-amber-100 px-5 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 text-sm text-amber-900"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <span>Sin conexión a internet. Puedes ver la app, pero no se guardarán cambios hasta que vuelva la señal.</span>
    </div>
  )
}
