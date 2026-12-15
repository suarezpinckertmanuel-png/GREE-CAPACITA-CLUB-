/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Versión de la app publicada, ej. "1.0.0 (2844a54)". La define vite.config.ts. */
declare const __APP_VERSION__: string
