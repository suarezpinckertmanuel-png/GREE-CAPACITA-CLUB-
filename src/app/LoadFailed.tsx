import { RefreshCw, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/Button'

export function LoadFailed() {
  return (
    <div className="space-y-4 rounded-xl border border-slate-200 p-5 text-center">
      <WifiOff className="mx-auto size-8 text-slate-400" aria-hidden />
      <p className="font-semibold">No se pudo abrir esta pantalla</p>
      <p className="text-sm text-slate-600">Revisa tu conexión a internet e intenta de nuevo.</p>
      <Button variant="secondary" onClick={() => window.location.reload()}>
        <RefreshCw className="size-5" aria-hidden />
        Reintentar
      </Button>
    </div>
  )
}
