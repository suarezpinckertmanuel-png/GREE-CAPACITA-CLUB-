# Supabase (base de datos de GREE Capacita)

Esta carpeta guarda **cómo debe ser** la base de datos. Nada aquí es secreto.

| Carpeta / archivo | Para qué sirve |
| --- | --- |
| `migrations/` | Cambios de la base de datos (tablas, reglas de seguridad RLS, funciones). Cada archivo es un paso numerado por fecha y **nunca se edita** una vez publicado: los cambios nuevos van en archivos nuevos. |
| `config.jsonc` | Configuración para probar Supabase en una computadora (desarrollo local). No afecta al proyecto real. |

## Proyecto real

- Proyecto: `gree-capacita` (ref `oeodidozzjcjthskzfhv`), región São Paulo (sa-east-1), plan Free.
- URL: https://oeodidozzjcjthskzfhv.supabase.co
- La URL y la clave publishable están en `.env.production` (son públicas).

## Cómo llegan los cambios al proyecto real

1. Los cambios se escriben como archivos en `migrations/`.
2. Se aplican al proyecto con el conector de Supabase, en el mismo orden de los archivos.
3. Opcional: el flujo **"Base de datos (Supabase)"** (`.github/workflows/supabase-deploy.yml`) puede
   aplicarlos desde GitHub Actions, ejecutándolo a mano, si se cargan estos secretos en GitHub
   (Settings → Secrets and variables → Actions):
   - `SUPABASE_ACCESS_TOKEN`: token personal de Supabase (**secreto**).
   - `SUPABASE_DB_PASSWORD`: contraseña de la base de datos (**secreto**).

Los secretos nunca se escriben en el código ni en el chat.
