# Guided action wizards

Tres asistentes visuales en **Visão geral** para completar las acciones principales sin navegar por todos los módulos. Los asistentes usan la API existente; no cambian el motor de cálculo ni los datos históricos.

## Specs

- **S1 — Tres accesos.** Visão geral muestra tres botones/tarjetas claras: **Novo cliente e contrato**, **Novo lançamento** y **Fechamento assistido**.
- **S2 — Ventana guiada.** Cada asistente abre una ventana modal accesible con pasos numerados, botões **Voltar**, **Próximo** y **Cancelar**, cierre con Escape, foco contenido y mensajes de error en portugués.
- **S3 — Cliente + contrato.** El asistente crea en un flujo: cliente, contrato (por hora o abono) y una vigência inicial editable con las tarifas por defecto. Al terminar selecciona cliente/contrato en el panel y refresca la vista.
- **S4 — Lançamento.** Permite elegir cliente y contrato, registrar fecha/horario/tipo/pausas/feriado/equipamentos/observação, consultar la prévia del valor desde la API y guardar el lançamento. Si no hay contrato, ofrece ir al asistente de cliente.
- **S5 — Fechamento.** Permite elegir contrato y mes, revisar el resumen y la situación actual, y ejecutar la acción válida: crear rascunho, enviar para conferência, marcar como faturado, marcar como pago o abrir el PDF. No inventa transiciones inválidas.
- **S6 — Frescura de datos.** Al guardar, la vista de Visão geral vuelve a consultar el resumen del contrato/mes; los asistentes no dejan totales viejos en pantalla.
- **S7 — Sin regresiones.** No se cambian los endpoints, el cálculo, la inmutabilidad de meses cerrados, el login/MFA, la CSP ni los flujos existentes de Parámetros, Lançamentos y Fechamento.

## Tasks

- **W1** — Componente `WizardDialog` reutilizable (modal, pasos, foco, Escape, errores, busy). (inline/delegado)
- **W2** — Asistente cliente + contrato + vigência inicial; refresco y selección de scope. (inline/delegado)
- **W3** — Asistente de lançamento con selección de cliente/contrato, equipamentos, prévia y guardado. (inline/delegado)
- **W4** — Asistente de fechamento con resumen, estado y acción válida. (inline/delegado)
- **W5** — Tarjetas de acceso en Visão geral y `refreshData` en App/Overview. (inline/delegado)
- **W6** — Verificación: build, tests, navegador real desktop/móvil, flujo completo de cada asistente, errores y cierre. (verificación del padre)

## Log

- **L1** — «Quiero que en el modulo Visão general, crees tres botones... el primer boton sera para crear un cliente y un contrato..., el segundo sera para el Lanzamiento..., y el ultimo para lo relacionado con el Fechamento, tres botones, tres asistentes...».
- **L2** — Investigación del proyecto y del Excel realizada desde `docs/spreadsheet-analysis.md` y `docs/domain-specification.md`. Cuestionario para Ronaldo reducido a 10 preguntas esenciales y enviado por Telegram (mensaje 3699). El cuestionario y la plataforma de respuestas quedaron fuera del repositorio de RMA, en `RMA_Questionario`, para que no formen parte del proyecto. Las respuestas definirán los puntos ciegos y posibles correcciones posteriores.

- **L3** — Implementación completada: `WizardDialog`, tres asistentes, tarjetas en Visão geral, selección de scope y `refreshData`. Verificación local: build web correcto; 204/204 tests; QA Chromium 1440×1000 creando cliente+contrato+vigencia, guardando un lançamento con prévia y creando un rascunho de cierre; QA 390×844 sin overflow, Escape cierra el modal y cero errores de consola. Pendiente commit/revisión nativa/despliegue.

- **L4** — Revisión nativa `review-7889e760eeb3d17a` aprobada con advertencias informativas (popup del PDF, reintentos de equipos/prévia, validación densa y creación ambigua). CI `46337247869` verde. Desplegado en `https://rmasolucoes.duckdns.org/app/`; `/`, `/app/`, `/api/health` 200 y vecinos intactos.
