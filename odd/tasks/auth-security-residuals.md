# Auth security residual advisories

Backlog para cerrar los avisos no bloqueantes que quedaron tras la revisión de `60b496f`. El código actual está aprobado y desplegado; este documento no autoriza cambios por sí solo ni reabre la revisión `review-8b0b5f1afc11f02c`.

## Contexto

- Candidato revisado: `60b496f` (`fix(auth): remediate MFA and limiter advisories`).
- Revisión nativa aprobada: `review-8b0b5f1afc11f02c`.
- Estado en producción: `/`, `/app/` y `/api/health` 200; CSP activa; vecinos intactos.
- Los tres puntos siguientes son advertencias informativas de la revisión, no defectos que bloqueen el uso normal.

## Specs

- **S1 — Limitador acotado.** Un cliente no autenticado no debe poder crecer indefinidamente `rate_limits` con claves distintas durante una ventana activa. La solución debe conservar la semántica actual: no borrar límites activos, no bloquear globalmente a claves nuevas por un mapa lleno y mantener `429` + `Retry-After`.
- **S2 — Salida segura de confirmación.** Si la confirmación de códigos de recuperación queda ambigua o el lote fue reemplazado por otra sesión, el operador debe poder resolver la pantalla sin perder un conjunto de códigos que no haya guardado. No se debe habilitar `Descartar` cuando el servidor pudo haber confirmado el lote.
- **S3 — Último código de recuperación.** Regenerar códigos usando el último código disponible no debe dejar al operador sin recuperación si la respuesta se pierde. El código usado para iniciar la regeneración no debe consumirse de forma irreversible antes de que el nuevo lote esté confirmado o entregado de forma segura.
- **S4 — Sin regresiones.** Cualquier cambio debe preservar el login normal, MFA TOTP, recuperación, refresh con rotación y detección de reuso, rate limiting, CSP, auditoría y los 204 tests actuales.

## Tasks

- **R1 — Acotar el crecimiento de `rate_limits`.** (pendiente)
  - Origen: `packages/backend/src/auth.js:69`; tabla en `packages/backend/src/db.js`.
  - Reproducción: enviar logins con miles de e-mails distintos dentro de 15 minutos; verificar filas activas y crecimiento del archivo SQLite.
  - Opciones, en orden de preferencia:
    1. Limitador compartido en Redis con TTL; la tabla local queda solo como respaldo.
    2. `limit_req` en Nginx para `/api/auth/login` y `/api/auth/refresh`, con zona por IP y límites por ruta.
    3. Cap por scope con un bucket global de respaldo, documentando el trade-off de disponibilidad.
  - Aceptación: un flood de claves distintas no crece sin límite; una clave existente conserva su bloqueo; una clave nueva no recibe `429` solo porque el mapa está lleno; suite verde.
  - Riesgo: item 2 (seguridad) y item 5 (infraestructura/edge). Requiere revisión nativa.

- **R2 — Resolver la pantalla de confirmación bloqueada.** (pendiente)
  - Origen: `packages/web/src/modules/Account.jsx:73-75`; endpoint `POST /api/auth/mfa/recovery-codes/confirm` en `packages/backend/src/auth.js`.
  - Reproducción: activar MFA, generar un lote pendiente, simular pérdida de respuesta; luego reemplazar/confirmar el lote desde otra sesión (o esperar expiración) y reintentar desde la pantalla original.
  - Opciones:
    1. Endpoint de estado autenticado que indique si el lote está `pending`, `confirmed` o `superseded`, y una acción `Salir sin descartar` que solo recargue la vista.
    2. Incluir el `batch_id` y un estado de generación en la respuesta de cuenta para reconciliar al montar.
    3. Permitir regenerar desde la misma pantalla sin habilitar `Descartar`.
  - Aceptación: el operador puede salir de la pantalla sin borrar códigos no guardados; una confirmación ambigua no habilita `Descartar`; una confirmación definitiva 4xx permite una salida segura; tests de UI y backend.
  - Riesgo: item 3 (contrato de UI/API) y item 6 (cobertura de UI).

- **R3 — Consumo del último código de recuperación.** (pendiente)
  - Origen: `packages/backend/src/auth.js` (regeneración y `consumeRecoveryCode`); tabla `mfa_recovery_codes`.
  - Reproducción: dejar un solo código confirmado, perder el autenticador, regenerar con ese código y cortar la respuesta antes de mostrar el nuevo lote.
  - Opciones:
    1. Marcar el código como `reserved` al iniciar la regeneración y consumirlo solo al confirmar el nuevo lote; liberar la reserva si el lote expira.
    2. Generar el nuevo lote en dos fases y devolver un `generationToken` que permita recuperar el lote ya generado sin volver a consumir un código.
    3. Impedir regenerar con el último código y ofrecer desactivar MFA con contraseña + código antes de regenerar.
  - Aceptación: una respuesta perdida no deja al operador sin códigos utilizables; el código usado no puede reutilizarse para login mientras la reserva esté activa; al confirmar se consume exactamente una vez; tests de concurrencia y expiración.
  - Riesgo: item 1 (datos de autenticación) y item 2 (seguridad). Requiere revisión nativa.

## Orden sugerido

1. **R1** primero si el VPS recibe tráfico hostil o se quiere eliminar el crecimiento de SQLite.
2. **R2** después, porque mejora la recuperación operativa sin tocar el modelo de códigos.
3. **R3** al final, porque requiere estado adicional y pruebas de concurrencia.

## Log

- **L1** — «documentalo para atacarlo despues».
- **L2** — Documentadas las tres advertencias residuales de `review-8b0b5f1afc11f02c` con reproducción, opciones, aceptación y riesgo. Sin cambios de código.
