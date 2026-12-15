import { Outlet } from 'react-router'

/**
 * Estructura base de la app para usuarios (mobile-first).
 * La navegación inferior se añadirá cuando existan las secciones reales (Fase 9).
 */
export function AppShell() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white md:my-6 md:min-h-[calc(100dvh-3rem)] md:rounded-2xl md:border md:border-slate-200">
      <header className="border-b border-slate-100 px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4">
        {/*
          Marca temporal en texto. Se reemplazará por los logotipos oficiales
          (GREE LOGO COLOR.png y MAINter PROYECTOS LOGO HORIZONTAL FULL COLOR.png)
          en cuanto estén disponibles en src/assets/brand/.
        */}
        <p className="text-lg font-bold tracking-tight text-gree-blue">GREE Capacita</p>
        <p className="text-xs text-slate-500">Un programa respaldado por Mainter Proyectos</p>
      </header>
      <main className="flex-1 px-5 py-6 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        <Outlet />
      </main>
    </div>
  )
}
