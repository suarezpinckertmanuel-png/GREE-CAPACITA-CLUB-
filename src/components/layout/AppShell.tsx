import { Outlet } from 'react-router'
import greeLogo from '@/assets/brand/gree-logo-color.png'
import mainterLogo from '@/assets/brand/mainter-logo-color.png'
import { OfflineBanner } from '@/pwa/OfflineBanner'
import { BottomNav } from './BottomNav'

/**
 * Estructura base de la app para usuarios (mobile-first).
 * Usuarios aprobados ven además la navegación inferior (Fase 9).
 */
export function AppShell() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white md:my-6 md:min-h-[calc(100dvh-3rem)] md:rounded-2xl md:border md:border-slate-200">
      <OfflineBanner />
      <header className="border-b border-slate-100 px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4">
        <img src={greeLogo} alt="GREE" width={640} height={133} className="h-7 w-auto" />
        <p className="mt-1.5 text-sm font-semibold text-gree-blue">Club GREE Capacita</p>
      </header>
      <main className="flex-1 px-5 py-6">
        <Outlet />
      </main>
      <footer className="flex items-center justify-center gap-2 border-t border-slate-100 px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <span className="text-xs text-slate-500">Un programa respaldado por</span>
        <img src={mainterLogo} alt="Mainter Proyectos" width={480} height={122} className="h-8 w-auto" />
      </footer>
      <BottomNav />
    </div>
  )
}
