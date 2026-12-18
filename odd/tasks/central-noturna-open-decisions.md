# Central Noturna — decisiones abiertas y no verificados

Esta ficha evita que un agente nuevo cierre por su cuenta asuntos que Wilkin dejó abiertos o convierta una limitación de evidencia en un éxito.

## Specs

- **S1 — Pendiente significa pendiente:** si una decisión aparece aquí, no se implementa, no se compra, no se recarga y no se ofrece como resuelta sin una decisión posterior y expresa de Wilkin.
- **S2 — No verificado no es fallo ni PASS:** se conserva la etiqueta «no verificado» hasta obtener la evidencia indicada.
- **S3 — Al cerrarse, se mueve:** cuando Wilkin decida o se obtenga la evidencia, se actualiza esta ficha y la ficha temática en el mismo trabajo.

## Decisiones abiertas

| Tema | Estado verdadero | Qué no debe hacerse |
|---|---|---|
| Coste y saldo de DeepSeek en Suporte | El 16/12/2026 el saldo conocido era US$ 0,98. Wilkin decidió el 17/12 «Déjalo así por ahora», sin recargar. El techo de coste concreto sigue sin decidir. | No recargar, no fijar un techo inventado y no volver a plantearlo sin un hecho nuevo. |
| Cadena local guidance/CNPJ | La cadena/candidato `46cdaa3` (`local/mascota-cnpj-aclaracion`) sigue sin integrar. | No mergearla de paso con otra remediación; exige revisión y puerta propias. |
| Contacto comercial en Suporte | Sigue pendiente decidir/configurar el contacto comercial diferenciado en Suporte. Relacionado históricamente con la rama `feat/rma-public-contact`, preservada fuera de producción. | No publicar un contacto supuesto ni integrar la rama sin decisión de fondo de Wilkin. |
| Guía de planes futuros | `Central-Noturna-Guia-Planos-Futuros.pdf` y su fuente siguen en evaluación desde el 09/12/2026. No es la guía vigente del operador. | No sustituir la guía 2.0 ni prometer sus fases como roadmap aprobado. |
| Rate limits y escaneo de secretos de Suporte | Quedan por confirmar los límites documentados y el comportamiento ante prompts con cadenas largas tipo slug/hash. | No afirmar límites no comprobados en vivo ni cambiarlos sin auditoría específica. |
| Snapshots y backups antiguos | Las limpiezas de datos no podaron snapshots/backups antiguos de `/app/data`. | No borrarlos dentro de otra tarea; requieren inventario y decisión separada. |
| Retención de imágenes Docker | El despliegue informa y conserva etiquetas según la política del proyecto; la acumulación del host es un problema operativo separado. | No ejecutar podas amplias ni `docker image prune -a`; borraría puntos de rollback si se hace a ciegas. |
| App Android | Diseño, stack, cuestionario y plan de fases están cerrados; el arranque de código no está autorizado por esta ficha. | No iniciar Fase 0 o Fase 1 sin la puerta expresa correspondiente. |

## No verificados que siguen abiertos

### Fundido de la mascota en el instante del cambio

- **Qué sí se verificó:** poses limpias en capturas, ausencia de dos actos simultáneos y, en la remediación del PR #53, rampas automáticas de opacidad de entrada/salida medidas en el DOM.
- **Qué falta:** presenciar el fundido a la pose neutra en el instante exacto o una grabación temporal fina que lo demuestre.
- **Cómo se cierra:** confirmación visual de Wilkin en su pantalla o evidencia de grabación diseñada para ese instante. Las capturas espaciadas de 1712I y 1712J no bastan.

### Confirmación visual de Wilkin en su teléfono real

- **Qué falta:** que Wilkin confirme en su móvil real el panel tras los PR #52–#55: radar, asistente, previa, importe recién guardado sin «…» perceptible y fluidez de la mascota.
- **Qué sí se verificó:** la lógica y los tests del PR #55, su despliegue y que el código desplegado recalcula 87/87 visitas sin error antes de la limpieza; tras la limpieza, la base final quedó íntegra con sus 7 visitas.
- **Cómo se cierra:** uso real de Wilkin o una pasada corta diseñada con su teléfono. No se sustituye por emulador ni por capturas de escritorio.

### Fila recién guardada tras el PR #55

- **Estado:** el PR #55 está desplegado y su comportamiento está cubierto por tests y CI; la medición de la remediación dio 0 segundos de placeholder para la fila sembrada con `amountCents`.
- **Matiz:** la confirmación viva específica «guardar y ver el valor final al instante en producción» no se ejecutó como pasada separada tras el despliegue. Forma parte de la confirmación visual pendiente y no debe citarse como pasada viva 1712K si no se hace.

## Cerrado y no reabrir sin hechos nuevos

- **Entrega del panel:** la auditoría 1712J dio APTO PARA ENTREGA y el único hallazgo de esa pasada se remedió en el PR #55, ya desplegado.
- **Guía:** contenido, páginas y hash verificados sobre el archivo descargado; ya no es un no verificado.
- **Datos QA:** todas las series y el cliente propio del 16/12 se borraron con backup y restauración probada; solo quedan los dos ejemplos.
- **Videos sin mascota:** la primera producción se regrabó tras encontrar la causa geométrica del zoom; los archivos finales sí la muestran.
- **DeepSeek sin recargar:** no es una tarea olvidada, es la decisión vigente de Wilkin.

## Tasks

- **T1 | S1–S3 | hecho** — Consolidar pendientes y límites de evidencia.
- **T2 | S1 | permanente** — Antes de actuar sobre cualquier fila de la tabla, comprobar si Wilkin la reabrió expresamente.
- **T3 | S2 | permanente** — Mantener separados «desplegado», «probado en suite», «verificado en vivo» y «confirmado por Wilkin».

## Log

- **L1:** Esta ficha se creó el 18/12/2026 a partir de los pendientes registrados en la memoria del proyecto y de los apartados «No verificado» de las auditorías Post53 y Post54.
- **L2:** Ningún pendiente de esta ficha autoriza trabajo por sí solo. Su función es impedir decisiones silenciosas y afirmaciones sin evidencia.
