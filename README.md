# GREE Capacita

Programa de fidelización, capacitación y beneficios para técnicos y socios comerciales de **GREE Bolivia**, administrado por **Mainter Proyectos**.

Aplicación web *mobile-first* instalable como app (PWA) en Android, iPhone y computadora.

## Tecnología

| Parte | Herramienta |
| --- | --- |
| Pantallas | React 19 + TypeScript + Vite |
| Estilos | Tailwind CSS 4 (colores oficiales en `src/styles/index.css`) e iconos Lucide |
| App instalable | vite-plugin-pwa (manifiesto + Service Worker) |
| Base de datos, usuarios y fotos | Supabase (PostgreSQL, Auth, Storage) |
| Publicación | Netlify (configurado en `netlify.toml`) |

## Estructura de carpetas

```
src/
  app/            Arranque de la app y rutas
  components/     Piezas visuales reutilizables (layout/, ui/)
  features/       Funcionalidades por dominio (auth/, y luego ventas, puntos, premios…)
  lib/            Conexión a Supabase, variables de entorno y utilidades
  pages/          Pantallas
  pwa/            Instalación y actualización de la app
  styles/         Estilos globales e identidad visual
  types/          Tipos de la base de datos (se generan desde Supabase)
public/           Íconos y archivos estáticos
supabase/         Base de datos: cambios (migrations/) y configuración local
.github/workflows Revisión automática del código y publicación de la base de datos
```

## Automatizaciones (GitHub Actions)

- **Revisión de código** (`ci.yml`): en cada cambio comprueba que la app compile y pase el lint.
- **Base de datos (Supabase)** (`supabase-deploy.yml`): opcional, se ejecuta a mano para aplicar `supabase/migrations/` al proyecto real (necesita secretos en GitHub). Ver `supabase/README.md`.

## Comandos

```bash
npm install        # instalar dependencias
npm run dev        # servidor local en http://localhost:5173
npm run build      # versión de producción en dist/
npm run lint       # revisión de código
npm run preview    # probar la versión de producción (incluye la PWA)
```

## Variables de entorno

La versión publicada usa `.env.production`, que contiene solo la URL y la clave **pública** del proyecto de Supabase. Para usar otro proyecto en tu computadora, copia `.env.example` como `.env.local`. **Solo claves públicas**: nunca la clave `service_role` / `secret`. La app detecta y rechaza una clave secreta pegada por error.

## Seguridad

- Los permisos reales se aplican en la base de datos con Row Level Security (RLS), no en las pantallas.
- El Service Worker solo guarda en caché la app; los datos siempre se leen del servidor.

## Fases

Fase 1 (esta): aplicación base, PWA, estructura, conexión preparada con Supabase y publicación en Netlify.
Las siguientes fases (Supabase, base de datos, autenticación por SMS, ventas, puntos, etc.) se implementan una por una con autorización.

> Logotipos oficiales: originales en `brand/` (sin modificar). La app usa copias recortadas solo en el margen transparente (`src/assets/brand/`), y los íconos del celular ponen el logo GREE completo sobre fondo blanco, sin deformarlo.
