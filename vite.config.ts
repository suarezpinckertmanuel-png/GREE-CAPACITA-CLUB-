import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Colores oficiales (ver src/styles/index.css)
const GREE_BLUE = '#014099'

// Versión visible en la app (Mi perfil y /estado) para dar soporte:
// número de package.json + código corto del commit publicado (Netlify lo entrega en COMMIT_REF).
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const commit = (process.env.COMMIT_REF ?? 'local').slice(0, 7)
const APP_VERSION = `${pkg.version} (${commit})`

// https://vite.dev/config/
export default defineConfig({
  // La app se publica en la raíz del dominio (Netlify), por eso base = '/'.
  base: '/',
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        // Separa las librerías grandes en archivos propios: cargan en paralelo
        // y el navegador las mantiene en caché entre versiones de la app.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt': la app avisa cuando hay una versión nueva y el usuario decide actualizar.
      registerType: 'prompt',
      includeAssets: ['favicon-48x48.png', 'icons/apple-touch-icon-180x180.png'],
      manifest: {
        id: '/',
        name: 'GREE Capacita',
        short_name: 'GREE Capacita',
        description:
          'Programa de fidelización, capacitación y beneficios para técnicos y socios comerciales de GREE Bolivia. Administrado por Mainter Proyectos.',
        lang: 'es-BO',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // 'any': en tablets también se puede girar la pantalla.
        orientation: 'any',
        background_color: '#FFFFFF',
        theme_color: GREE_BLUE,
        categories: ['business', 'education', 'productivity'],
        // Accesos directos al mantener presionado el ícono de la app (Android).
        shortcuts: [
          { name: 'Registrar venta', short_name: 'Registrar', url: '/ventas/nueva', icons: [{ src: 'icons/pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Mis puntos', short_name: 'Puntos', url: '/puntos', icons: [{ src: 'icons/pwa-192x192.png', sizes: '192x192' }] },
          { name: 'Premios', short_name: 'Premios', url: '/premios', icons: [{ src: 'icons/pwa-192x192.png', sizes: '192x192' }] },
        ],
        icons: [
          { src: 'icons/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: 'icons/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Solo se guarda en caché la "cáscara" de la app (HTML, JS, CSS, iconos).
        // Los datos de Supabase NUNCA se guardan en caché: siempre vienen del servidor.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
})
