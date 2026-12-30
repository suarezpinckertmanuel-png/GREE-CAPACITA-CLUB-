# Guía de operación — Club GREE Capacita

Guía para el equipo de Mainter Proyectos. No hace falta saber programar.

**Dirección de la app:** https://gree-capacita-club.netlify.app
**Panel Mainter:** entra con tu cuenta de administrador y toca **Panel Mainter** (o abre `/admin`).

## 1. Cómo se instala la app

| Teléfono | Pasos |
|---|---|
| Android (Chrome) | Abrir el enlace → en el inicio aparece **Instalar** (o menú ⋮ → *Instalar aplicación*). |
| iPhone / iPad | Abrir el enlace **en Safari** → botón **Compartir** → **Añadir a pantalla de inicio**. |
| Computadora | Abrir el enlace en Chrome, Edge o Safari. En Chrome/Edge se puede instalar con el ícono de la barra de direcciones. |

Cuando se publica una versión nueva, la app muestra **“Hay una nueva versión”**: tocar **Actualizar**.

## 2. Alta de un participante

1. El participante abre la app → **Ingresar o crear cuenta** → **Crear cuenta** con su **CI**, **celular** y una **contraseña**.
2. Completa su perfil (nombre, ciudad, tienda, tipo de socio). Queda **pendiente de aprobación**.
3. Mainter: **Panel → Usuarios** → filtro *Pendientes* → revisar datos → **Aprobar** (o *Rechazar* con motivo).
   Al aprobar, el sistema le asigna su código `GC-XXXX`.
4. Si trabaja en varias tiendas, en **Usuarios → Editar** se agregan sus tiendas.

**Contraseña olvidada:** la versión 1.0 todavía no tiene recuperación de contraseña (ni por SMS ni desde el panel).
Por ahora, pedirlo al equipo técnico. Es la primera mejora recomendada (ver `PENDIENTES.md`).

## 3. Rutina diaria (10–15 minutos)

En el **Panel Mainter** los números naranjas indican cuántas cosas esperan revisión.

1. **Usuarios** pendientes → aprobar o rechazar.
2. **Ventas** pendientes y *En auditoría* → abrir, mirar las 2 fotos (etiqueta y comprobante) → **Confirmar** o **Rechazar** con motivo.
   - Solo una venta **confirmada** da puntos y sellos (se acreditan solos al confirmar).
   - Un administrador no puede revisar su propia venta.
3. **Canjes** → aprobar → preparar → **Entregado** (o rechazar: los puntos se devuelven solos).
4. **Retail** → revisar check-ins de exhibición y demos.
5. **Puntos y sellos → Hitos** → marcar como entregados los premios por sellos.

## 4. Procesos automáticos (no hay que hacer nada)

| Proceso | Cuándo | Qué hace |
|---|---|---|
| Confirmación automática | Todos los días 00:15 (hora de Bolivia) | Confirma ventas pendientes con más de 30 días que cumplen todas las condiciones (fotos, sin auditoría abierta, usuario aprobado, equipos válidos). |
| Cierre del ranking semanal | Lunes 00:05 (hora de Bolivia) | Guarda el ganador de la semana anterior. Las semanas cerradas no se modifican. |
| Mantener activa la base | Cada hora | Netlify consulta la base para que el plan gratis de Supabase no la pause. Se ve en **Netlify → Functions → mantener-activa**, no en el Panel. |

Historial y ejecución manual: **Panel → Auditoría y procesos**.

## 5. Inventario

- **Inventario → Productos:** cada modelo con su código y BTU.
- **Inventario → Importar:** archivo CSV (Excel → *Guardar como CSV*) con columnas `serial`, `codigo_producto`, `codigo_tienda`. Acepta separador `,` o `;`. Máximo 5.000 filas por archivo.
- Un serial solo se puede vender una vez. Si una venta se rechaza, sus equipos quedan **bloqueados** y Mainter decide si los libera.

## 6. Premios, puntos y parámetros

- **Catálogo de premios:** crear premio (nombre, puntos, stock, imagen, nivel mínimo, fechas). *El catálogo está vacío hasta que Mainter cargue los premios reales.*
- **Puntos y sellos:** ajustes manuales siempre con motivo (quedan en el historial). Cambio de nivel (Registrado / Verificado / Embajador) también con motivo.
- **Parámetros:** reglas configurables (porcentaje de auditoría, días de confirmación automática, límites Retail, etc.). Cada cambio pide motivo y queda registrado.
- **Exportar:** descarga usuarios, ventas, puntos, canjes, etc. para Excel.
- **Registro de acciones:** quién hizo cada cambio y cuándo.

## 7. Cuentas y servicios

| Servicio | Para qué | Quién entra |
|---|---|---|
| Netlify | Publica la app (se actualiza sola desde GitHub). | Dueño de la cuenta Netlify. |
| Supabase | Base de datos, usuarios, fotos y procesos automáticos. | Dueño del proyecto Supabase. |
| GitHub | Código fuente y pruebas automáticas. | Dueño del repositorio. |

Nunca compartas contraseñas ni claves “secret / service_role” por chat, correo o WhatsApp.

## 8. Si algo falla

1. Abrir `/estado` en la app: muestra versión, conexión con el servidor y sesión.
2. Anotar la **versión** (aparece al final de *Mi perfil*) y una captura de pantalla.
3. Si la app abre pero nadie puede ingresar: revisar en Supabase si el proyecto está **Paused** y tocar **Resume/Restore project** (tarda unos 5 minutos; los datos no se pierden).
4. Si una publicación nueva salió mal: **Netlify → Deploys →** elegir la publicación anterior → **Publish deploy** (vuelve atrás en segundos, sin tocar datos).
