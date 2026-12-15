# Seguridad de GREE Capacita

Resumen de cómo se protege la app y de los avisos conocidos del panel de Supabase.

## Capas de protección

| Capa | Qué hace |
|---|---|
| Base de datos (RLS) | Todas las tablas tienen reglas por fila. Cada participante ve solo lo suyo y Mainter ve todo. Sin sesión no se ve nada. |
| Funciones del servidor | Puntos, sellos, ventas, canjes, Retail, parámetros y auditoría solo cambian con funciones que validan permisos y datos. La app nunca escribe esas tablas directamente. |
| Registros | `audit_logs` guarda quién hizo qué y cuándo. Nadie puede editarlo. |
| Archivos | Las fotos de ventas y de Retail están en buckets privados, con enlaces temporales. Solo las imágenes de premios son públicas. |
| Registro de cuentas | La función `register` limita las cuentas nuevas a 10 por hora por conexión y 200 por hora en total (Parámetros → `security.*`). Solo responde a la app publicada. |
| Navegador | Cabeceras CSP, HSTS, X-Frame-Options y otras (ver `netlify.toml`). La app solo carga sus propios archivos y Supabase. |
| Secretos | Nunca están en el código ni en GitHub. La clave pública de Supabase es pública por diseño. |
| Automático | GitHub corre en cada cambio el lint, la compilación, `npm audit` y las pruebas de seguridad de la base (`scripts/test-db.sh`). |

## Avisos conocidos del panel de Supabase (revisados)

- **0029 `authenticated_security_definer_function_executable`**: es intencional. Son las funciones que la app llama a propósito (`admin_*`, `submit_*`, canjes, rankings, Retail, `check_serial`, `register_profile`). Cada una revisa adentro quién llama: Mainter, participante aprobado o permiso del rol. Las pruebas lo verifican.
- **`auth_leaked_password_protection`**: necesita el plan Pro de Supabase. Activarlo al pasar a Pro (Authentication → Sign In / Providers → Email).
- **`multiple_permissive_policies`** en `roles`, `permissions`, `role_permissions` y `store_users`: solo afecta el rendimiento, y esas tablas son muy chicas. Unir las reglas requiere borrar reglas (DROP POLICY), lo que pide una confirmación manual. Se deja así a propósito.
- **`unused_index`**: es normal mientras haya pocos datos.

## Ajustes que hace Mainter en el panel de Supabase

1. Authentication → Sign In / Providers → desactivar **Allow new users to sign up**. Las cuentas se crean solo con la función `register`, que sigue funcionando.
2. En la misma pantalla, en **Email**: poner **Minimum password length = 8** y en **Password requirements** elegir letras y números.
3. Con el plan Pro: activar **Leaked password protection**.
