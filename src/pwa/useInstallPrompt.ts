import { useSyncExternalStore } from 'react'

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
  // iPadOS se presenta como "Macintosh" pero tiene pantalla táctil.
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  )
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

// El navegador puede lanzar "beforeinstallprompt" antes de que React dibuje la
// pantalla. Por eso lo escuchamos apenas se carga este archivo (desde main.tsx)
// y lo guardamos aquí, para que cualquier pantalla pueda usarlo después.
let deferred: BeforeInstallPromptEvent | null = null
let installed = typeof window !== 'undefined' && isStandalone()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as BeforeInstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    emit()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getState(): InstallState {
  if (installed) return 'installed'
  if (deferred) return 'available'
  return isIos() ? 'ios' : 'unavailable'
}

async function install() {
  const event = deferred
  if (!event) return
  await event.prompt()
  await event.userChoice
  // El evento solo se puede usar una vez.
  deferred = null
  emit()
}

export function useInstallPrompt() {
  const state = useSyncExternalStore(subscribe, getState, () => 'unavailable' as InstallState)
  return { state, install }
}
