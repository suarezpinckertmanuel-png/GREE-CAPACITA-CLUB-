import { Download, Share } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useInstallPrompt } from './useInstallPrompt'

/** Ofrece instalar la app (Android/escritorio) o explica cómo hacerlo en iPhone. */
export function InstallHint() {
  const { state, install } = useInstallPrompt()

  if (state === 'available') {
    return (
      <Button variant="outline" onClick={() => void install()}>
        <Download className="size-5" aria-hidden />
        Instalar GREE Capacita
      </Button>
    )
  }
  if (state === 'ios') {
    return (
      <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
        <Share className="mt-0.5 size-4 shrink-0 text-gree-blue" aria-hidden />
        <span>
          Para instalar en iPhone: abre esta página en Safari, toca <strong>Compartir</strong> y luego{' '}
          <strong>Añadir a pantalla de inicio</strong>.
        </span>
      </p>
    )
  }
  return null
}
