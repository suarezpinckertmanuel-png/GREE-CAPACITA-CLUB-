// Mantiene despierta la base de datos de Supabase (plan gratis).
// Supabase pausa los proyectos gratis tras 7 días con poca actividad que llegue desde fuera.
// Netlify ejecuta esto solo, cada hora. Consulta la hora de la base: no lee ni cambia datos.
// Ver resultados: Netlify > Functions > mantener-activa.

// Los mismos valores PÚBLICOS de .env.production (las funciones no leen ese archivo).
// Si cambian allí, cambiarlos también aquí.
const SUPABASE_URL = 'https://oeodidozzjcjthskzfhv.supabase.co'
const PUBLISHABLE_KEY = 'sb_publishable_DyBaJhrYlLnm7WIiLeu4fw_6M_4Pteq'

const ATTEMPTS = 3

export default async () => {
  let lastError: unknown
  for (let i = 1; i <= ATTEMPTS; i++) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ping`, {
        method: 'POST',
        headers: { apikey: PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(8000),
      })
      const body = await res.text()
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`)
      console.log(`Base de datos activa. Hora del servidor: ${body}`)
      return
    } catch (error) {
      lastError = error
      console.warn(`Intento ${i} de ${ATTEMPTS} falló:`, error)
    }
  }
  // Que quede marcado como error en Netlify, no como ejecución correcta.
  throw new Error('La base de datos no respondió. Puede estar pausada: revisar Supabase.', { cause: lastError })
}

export const config = { schedule: '@hourly' }
