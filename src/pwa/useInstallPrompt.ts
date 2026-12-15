import { useEffect, useState } from 'react'

/** Evento no estándar de Chrome/Android para ofrecer la instalación. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

export type InstallState =
  /** Ya se está usando como app instalada. */
  | 'installed'
  /** Android/Chrome/Edge: se puede mostrar el botón "Instalar". */
  | 'available'
  /** iPhone/iPad: hay que usar "Compartir → Añadir a pantalla de inicio". */
  | 'ios'
  /** El navegador no ofrece instalación (o ya la rechazó). */
  | 'unavailable'

export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(isStandalone)

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const state: InstallState = installed
    ? 'installed'
    : deferred
      ? 'available'
      : isIos()
        ? 'ios'
        : 'unavailable'

  async function install() {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    setDeferred(null)
  }

  return { state, install }
}
