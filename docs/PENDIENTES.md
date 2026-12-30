# Pendientes y decisiones de Mainter — Club GREE Capacita

Estado al 15/12/2026 (versión 1.0.0). Todo lo marcado como **TEMPORAL** funciona hoy con un valor provisorio
que se cambia en **Panel → Parámetros**, sin programar.

## 1. Reglas de negocio que Mainter debe decidir

| Regla | Cómo funciona hoy | Parámetro |
|---|---|---|
| Lista real de premios del catálogo | Catálogo vacío | Panel → Catálogo de premios |
| Redondeo de puntos | Sin redondeo (hasta 4 decimales, se muestra con 1–2) | `points.rounding` |
| Requisitos para Verificado | Mainter cambia el nivel a mano, con motivo | `levels.verificado_requirements` |
| Requisitos para Embajador | Igual que Verificado | `levels.embajador_requirements` |
| Sobre qué se calcula el +10% por volumen | TEMPORAL: sobre los puntos de la venta (con multiplicador de nivel) | `volume.bonus_basis` |
| Devoluciones / cancelación de ventas confirmadas | No se pueden revertir; si hace falta, ajuste manual de puntos con motivo | — |
| Reversión de puntos y sellos | Solo por ajuste manual con motivo | — |
| Reutilización de números de serie | No se reutilizan; un equipo de venta rechazada queda bloqueado hasta que Mainter lo libere | `inventory.serial_reuse` |
| Verificación del cliente | Datos del cliente opcionales | `sales.customer_data_required` |
| Antigüedad máxima de una venta | Sin límite | `sales.max_days_old` |
| Permisos de Comprador en sala y Socio volumen | Sin permisos todavía: pueden registrarse pero no registrar ventas | Panel → Usuarios / permisos |
| El participante puede cancelar su canje | TEMPORAL: sí, mientras está “solicitado” (se devuelven los puntos) | `redemptions.user_can_cancel` |
| Semana en que cuenta un equipo para el ranking | TEMPORAL: la semana en que Mainter confirmó la venta | `rankings.week_basis` |
| Empate en el ganador semanal | TEMPORAL: todos los empatados ganan | `rankings.tie_rule` |
| Fórmula del ranking Retail | TEMPORAL: equipos confirmados ÷ equipos cargados a la tienda, últimos 90 días | `retail.ranking_formula` |
| Qué son las “compras” para niveles Retail | TEMPORAL: equipos cargados al inventario de la tienda en 90 días | `retail.levels_basis` |
| Confirmación automática a los 30 días | TEMPORAL: activada, solo si cumple todas las condiciones | `sales.auto_confirm_enabled` |
| ¿El CI se repite entre departamentos? | Se ignora la extensión (LP, CB…); un CI = una cuenta | — |

## 2. Pasos manuales pendientes (los hace el dueño de la cuenta)

1. **Supabase → Authentication → Sign In / Providers**: desactivar **Allow new users to sign up**.
   (La app crea las cuentas por su propio camino seguro; esto cierra la puerta trasera.)
2. **Supabase → Authentication → Policies / Password**: contraseña mínima **8** caracteres, con **letras y números**.
3. **Antes del lanzamiento con usuarios reales:** pasar Supabase a **plan Pro (USD 25/mes)**.
   El plan gratis pausa el proyecto tras 7 días de poco uso (la función `mantener-activa` lo evita, sin garantía de Supabase), no tiene copias de seguridad diarias y no permite
   la protección contra contraseñas filtradas.
4. Con el plan Pro: activar **Leaked password protection** (Authentication → Policies).
5. Opcional: dominio propio (ej. `club.greebolivia.com`) en **Netlify → Domain management**. Si se agrega, avisar para
   actualizar la lista de dominios permitidos del registro.

## 3. Mejoras futuras (no incluidas en la versión 1.0)

- Ingreso con código SMS (OTP). Hoy: CI + contraseña, por decisión del 15/12/2026. Requiere Twilio (~USD 0,22 por SMS a Bolivia).
- **Recomendado primero:** botón en *Panel → Usuarios* para que Mainter asigne una contraseña temporal a quien la olvidó.
- Recuperación de contraseña por el propio usuario (depende del SMS).
- Notificaciones push y registro de dispositivos (tablas `notifications`, `user_devices` del plan original).
- Tabla de clientes separada (hoy los datos del cliente van dentro de la venta).
- Captcha en el registro (hoy hay límite de cuentas por hora).
- Optimización de políticas de base de datos (solo rendimiento; requiere un cambio que Supabase marca como destructivo).
