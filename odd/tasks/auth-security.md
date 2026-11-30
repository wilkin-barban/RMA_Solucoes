# Auth security hardening

Especificación de la protección de acceso de la Central Noturna. Todas las decisiones de seguridad se aplican sin alterar el cálculo de cierres ni los datos existentes.

## Specs

- **S1 — MFA opcional, no obligatorio.** El operador puede activar la verificación en dos etapas con un código TOTP de 6 dígitos; el login normal sigue funcionando cuando está desactivada. Al activar o desactivar MFA se revocan las sesiones anteriores y se exige un nuevo login.
- **S2 — Intentos limitados.** Login, verificación MFA, refresh y cambio de contraseña tienen límites por ventana; al excederlos responden `429` con `Retry-After` y un mensaje en portugués.
- **S3 — Sesiones invalidadas.** Cambiar contraseña, cambiar e-mail, activar MFA o desactivar MFA incrementa `auth_version`, invalida los access tokens vigentes y revoca los refresh tokens.
- **S4 — CSP en `/app/`.** La aplicación usa scripts y estilos propios; la política restringe scripts, conexiones, fuentes y frames, manteniendo estilos inline para React y el visor PDF.
- **S5 — Auditoría de autenticación.** Se registran `auth.login_failed`, `auth.password_changed`, `auth.email_changed`, `auth.mfa_enabled`, `auth.mfa_disabled` y `auth.mfa_failed` en `audit_events`.
- **S6 — Sin regresiones.** Los flujos de login, refresh con rotación, restauración de sesión, cuenta, cierres y visitas siguen funcionando; los datos del volumen no se modifican destructivamente.

## Tasks

- **T1** — Migración aditiva de `auth_version`, `mfa_secret` y `mfa_enabled`; servicio TOTP. (inline, commit de seguridad)
- **T2** — Login con desafío MFA, setup/activación/desactivación y revocación de sesiones. (inline, commit de seguridad)
- **T3** — Rate limiting en login, MFA, refresh y cambio de contraseña. (inline, commit de seguridad)
- **T4** — Invalidación por versión en middleware y cambios de contraseña/e-mail. (inline, commit de seguridad)
- **T5** — CSP en el edge de `/app/`. (inline, commit de seguridad)
- **T6** — UI de cuenta y login para MFA; ayuda contextual y mensajes. (inline, commit de seguridad)
- **T7** — Pruebas de TOTP, MFA, rate limit, revocación y CSP; suite completa. (inline, commit de seguridad)

## Log

- **L1** — «el MFA dejalo opcional, pero implementalo».
- **L2** — Hardening aprobado junto con los hallazgos de auditoría: MFA opcional, rate limiting, CSP, invalidación de tokens y eventos de auditoría. Se preserva el flujo de refresh en `sessionStorage`.

- **L3** — Hallazgo crítico de la revisión nativa: el token de desafío MFA era aceptado como access token. Se rechazó cualquier token con `purpose` en `authenticate` y se agregó una regresión que usa el desafío en `/auth/me`; la corrección fue aprobada en la revisión `review-52e6c9b30d63b4a0`.
- **L4** — Segunda revisión `review-a2f3f144c9264f12` aprobó el endurecimiento del limitador y la auditoría de fallos. Advertencias no bloqueantes registradas: el límite de buckets puede provocar denegación de claves nuevas bajo una inundación distribuida; el test de código MFA futuro puede colisionar con la ventana aceptada; el límite de refresh por IP es agregado.
- **L5** — Verificado en producción: `/`, `/app/` y `/api/health` responden 200; `/no-existe` 404; CSP presente; vecinos `trindademasas` 200, `crmsofiamanager` 307 y `wilkinbarban` 200. CI `46329425625` verde.

- **S7 — Códigos de recuperación MFA.** Al activar MFA se generan 10 códigos de un solo uso, mostrados una única vez, guardados solo como hash. Permiten iniciar sesión sin el autenticador, regenerar códigos y desactivar MFA junto con la contraseña. Regenerar o desactivar consume el código usado; desactivar revoca sesiones.
- **T8** — Implementar códigos de recuperación MFA de extremo a extremo: tabla `mfa_recovery_codes`, generación/consumo, endpoints de login/regeneración, UI de cuenta/login, pruebas y documentación. (inline/delegado, commit de recuperación)

- **L6** — «avanza con los codigos»: se eligen 10 códigos de 12 caracteres base32, agrupados `XXXX-XXXX-XXXX`, hash SHA-256, un solo uso, con regeneración autenticada y desactivación de MFA por recuperación.

- **L7** — Implementación de recuperación: 10 códigos por generación, hash SHA-256, consumo atómico, login alternativo, regeneración y desactivación con contraseña + código. Pruebas: 201/201; build web correcto. Flujo de UI verificado con login por recuperación, visualización única, copia/salida y regeneración; la recarga conserva la sesión. Pendiente revisión nativa y commit.
- **L8** — Revisión nativa `review-9648977df86a318a` aprobada y reconocida. Advertencias no bloqueantes: el endpoint de regeneración usa `invalid_mfa_disable` como error genérico y, si se pierde la respuesta después de regenerar, los códigos nuevos pueden perderse aunque la sesión actual siga válida. CI `46331702887` verde; producción desplegada con `/`, `/app/`, `/api/health` 200, CSP presente y vecinos intactos.
