# Supabase (base de datos de GREE Capacita)

Esta carpeta guarda **cómo debe ser** la base de datos. Nada aquí es secreto.

| Carpeta / archivo | Para qué sirve |
| --- | --- |
| `migrations/` | Cambios de la base de datos (tablas, reglas de seguridad RLS, funciones). Cada archivo es un paso numerado por fecha y **nunca se edita** una vez publicado: los cambios nuevos van en archivos nuevos. |
| `config.jsonc` | Configuración para probar Supabase en una computadora (desarrollo local). No afecta al proyecto real. |

## Cómo llegan los cambios al proyecto real

1. Los cambios se escriben como archivos en `migrations/`.
2. Al llegar a la rama `main`, GitHub Actions ejecuta el flujo **"Base de datos (Supabase)"**
   (`.github/workflows/supabase-deploy.yml`), que aplica solo los archivos nuevos.
3. El flujo usa tres "secretos" guardados en GitHub (Settings → Secrets and variables → Actions):
   - `SUPABASE_PROJECT_ID`: identificador del proyecto (no es secreto, pero se guarda junto a los demás).
   - `SUPABASE_ACCESS_TOKEN`: token personal de Supabase (**secreto**).
   - `SUPABASE_DB_PASSWORD`: contraseña de la base de datos (**secreto**).

Estos valores nunca se escriben en el código ni en el chat.
