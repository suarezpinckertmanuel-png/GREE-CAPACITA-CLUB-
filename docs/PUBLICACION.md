# Publicación y mantenimiento técnico

## Cómo llega un cambio a los usuarios

```
Cambio en GitHub (rama) → Solicitud de integración (PR)
  → GitHub Actions: tipos, lint, build, 350 pruebas de base de datos, npm audit
  → Netlify: vista previa deploy-preview-N
  → Aprobación de Mainter → merge a main
  → Netlify publica https://gree-capacita-club.netlify.app (1–2 min)
  → La app avisa "Hay una nueva versión"
```

- **Frontend:** Netlify (`netlify.toml`: build, redirecciones SPA, cabeceras de seguridad y CSP, caché).
- **Variables públicas:** `.env.production` (URL y clave *publishable* de Supabase; son públicas por diseño). Nada secreto en el repositorio.
- **Base de datos:** `supabase/migrations/`. Se aplican en orden en el proyecto `oeodidozzjcjthskzfhv` (región São Paulo).
  Regla: migraciones solo aditivas (sin `DROP` ni borrado de datos).
- **Función de registro:** `supabase/functions/register` (Edge Function, sin JWT; usa la clave de servicio solo en el servidor).
- **Procesos programados:** `pg_cron` → `gree-auto-confirm-sales` (diario 04:15 UTC) y `gree-close-weekly-ranking` (lunes 04:05 UTC).

## Volver atrás

- **App:** Netlify → Deploys → elegir una publicación anterior → *Publish deploy*. No afecta datos.
- **Base de datos:** con plan Pro, Supabase guarda copias diarias (Database → Backups). En plan gratis no hay copias automáticas.

## Verificación de la versión 1.0.0 (15/12/2026)

- 14 migraciones aplicadas en producción, iguales a las del repositorio.
- Asesor de seguridad de Supabase: sin errores. Avisos aceptados documentados en `SEGURIDAD.md`.
- Procesos programados activos.
- 350 pruebas de base de datos, pruebas de pantallas en 360/390/412 px, tablet y computadora.
- Lighthouse (celular): rendimiento 92–95, accesibilidad 100, buenas prácticas 100, SEO 100.

## Comandos (para un desarrollador)

| Comando | Qué hace |
|---|---|
| `npm ci` | Instala dependencias |
| `npm run dev` | App local (necesita `.env.local`, ver `.env.example`) |
| `npm run typecheck` / `npm run lint` | Revisiones de código |
| `npm run build` | Compila la versión de producción |
| `npm run test:db` | Pruebas de base de datos en PostgreSQL local |
