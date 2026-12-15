# Supabase (base de datos de GREE Capacita)

Esta carpeta guarda **cómo debe ser** la base de datos. Nada aquí es secreto.

| Carpeta / archivo | Para qué sirve |
| --- | --- |
| `migrations/` | Cambios de la base de datos (tablas, reglas de seguridad RLS, funciones). Cada archivo es un paso numerado por fecha y **nunca se edita** una vez publicado: los cambios nuevos van en archivos nuevos. |
| `functions/` | Funciones del servidor (Edge Functions). `register`: crea cuentas con CI + celular + contraseña. |
| `tests/` | Pruebas de seguridad que se ejecutan en un PostgreSQL local desechable: `npm run test:db`. |
| `pending/` | Cambios preparados pero **no aplicados** todavía (se explica en cada archivo). |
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

## Base de datos actual (Fase 3)

| Tabla | Qué guarda | Quién puede verla |
| --- | --- | --- |
| `profiles` | Perfil de cada usuario: nombre, CI, ciudad, teléfono, tipo, estado, código GC-XXXX | Cada uno el suyo; Mainter todos |
| `roles`, `permissions`, `role_permissions` | Tipos de usuario y qué puede hacer cada uno | Usuarios con sesión (lectura); Mainter edita |
| `stores`, `store_users` | Tiendas y qué usuarios trabajan con cada una | Tiendas activas: usuarios con sesión; vínculos: cada uno los suyos |
| `system_settings` | Parámetros del programa (puntos, auditoría, Retail…) | Solo Mainter |
| `audit_logs` | Registro de acciones administrativas | Solo Mainter (nadie puede editarlo) |
| `products` | Modelos GREE con su capacidad en BTU (base de los puntos) | Usuarios con sesión (lectura); Mainter edita |
| `inventory_items` | Cada equipo con su número de serie, producto, tienda y estado (disponible / vendido / bloqueado) | Solo Mainter. Los usuarios validan un serial con `check_serial()` sin ver el inventario |
| `inventory_imports` | Historial de cargas de archivos CSV con sus errores por fila | Solo Mainter |
| `sales`, `sale_items` | Ventas (factura/nota) y cada equipo vendido. Estados: pendiente, en auditoría, confirmada, rechazada | Cada uno las suyas; Mainter todas. Solo se crean con `submit_sale()` |
| `sale_photos` + bucket privado `sale-photos` | Fotos de etiqueta y comprobante (enlaces temporales para verlas) | El dueño y Mainter |
| `audit_queue` | Auditorías: al azar (20%), sin fotos, 10+ equipos, manual | Solo Mainter |
| `points_ledger`, `stamp_ledger` | Historial de puntos (NUMERIC, 4 decimales) y sellos con saldo resultante. Se acreditan solos al confirmar una venta | Cada uno el suyo; Mainter todos. Nadie los edita |
| `user_balances` | Saldo actual de puntos y sellos | Cada uno el suyo; Mainter todos |
| `milestones`, `milestone_achievements` | Hitos de sellos (premios configurables) y quién los alcanzó / entrega | Hitos: todos; logros: cada uno los suyos |

Reglas automáticas: un usuario nuevo siempre queda **pendiente**; solo Mainter cambia estado, tipo, CI o
teléfono; al aprobar se genera un código **GC-XXXX** único; los cambios importantes quedan en `audit_logs`.
