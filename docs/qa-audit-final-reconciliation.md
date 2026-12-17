# Auditoría QA de Central Noturna — reconciliación local

Referencia: informe QA externo del 05 de diciembre de 2026, 51 hallazgos, H01–H52 excluyendo H49. Candidato: `2afe87b` en `fix/qa-audit-followup`. Build, OpenAPI y 701/701 pruebas pasaron; la integración de Cuenta también pasó 67 comprobaciones focalizadas y la revisión nativa `review-d3d714542117632d`. Estos resultados acreditan el candidato local original, no un despliegue en producción. La implementación integrada en `main` es `c8c8427`: 767/767 pruebas locales y la ejecución de CI `48081452367` pasaron. Los cortes de servidor y web de H52 cerraron las revisiones nativas `review-2470b8473e0dd2cf` y `review-2973449ee4652b3d`, respectivamente. La clasificación siguiente no es una afirmación de despliegue en producción.

**Disposición:** 45 verificados localmente dentro del alcance acordado, 4 no reproducidos, 1 parcial, 1 no es un defecto. «Verificado» significa que hay código y prueba o evidencia de ejecución previa documentada; no implica una nueva pasada por navegador para cada hallazgo.

| ID | Estado | Evidencia y límites |
|---|---|---|
| H01 | Verificado | Guardia de CNPJ único normalizado y comprobaciones de conflicto; `check:cnpj`, pruebas de recursos y verificación de despliegue registrada. |
| H02 | Verificado | La etiqueta de contrato compartida separa los modos fijo, abono y por hora; pruebas de etiqueta de contrato. |
| H03 | Verificado | El campo CNPJ cabe en la máscara; pruebas de layout y mediciones previas de viewport. |
| H04 | Verificado | Las lecturas de fecha/hora permanecen visibles por acuerdo, etiquetadas y con estilo separado; pruebas de renderizado de lectura de campos. |
| H05 | No reproducido | La entrada directa en el campo de fecha de tarifa funcionó en la ejecución anterior de Chromium. |
| H06 | Verificado | La creación de cliente rechaza CNPJ inválido o ausente con texto accionable; pruebas de error de parámetros. |
| H07 | Verificado | El alcance actual del contrato se llama seleccionado, no activo; pruebas del panel de contrato. |
| H08 | Verificado | El campo de nombre del cliente se apila en un panel estrecho; mediciones reales en Chromium en siete anchos. |
| H09 | Verificado | El formulario de lanzamiento identifica el feriado; la corrección de nombre del 08/12 se registró por separado en producción. |
| H10 | Verificado | El lanzamiento que cruza la medianoche divide las horas por día calendario y etiqueta los feriados en el día correcto; pruebas de visita nocturna. |
| H11 | Verificado | La ausencia previsualiza cero antes de guardar; pruebas de vista previa de visita. |
| H12 | Verificado | Chromium reprodujo el año corrupto; la entrada inválida restaura la fecha aceptada o se rechaza al enviar. |
| H13 | Verificado | El feriado inválido explica el campo y la acción correctiva; pruebas de error de parámetros. |
| H14 | Verificado | Las horas brutas y las horas netas por franja se etiquetan por separado; pruebas de etiquetas de métricas. |
| H15 | Verificado | Los fallos por foto sobredimensionada son visibles y recuperables; el límite acotado de fotos de piezas es 10 MB, no los 5 MB sugeridos en el informe. |
| H16 | Verificado | El visor de fotos del lanzamiento amplía las fotos y puede cerrarse por teclado; pruebas del visor. |
| H17 | Verificado | El desglose mensual incluye piezas y aviso de reconciliación; pruebas de transparencia de facturación. |
| H18 | Verificado | Los mismos bytes se rechazan dentro de una columna y se permiten entre columnas; fotos heredadas legibles comprobadas; pruebas de fotos del backend. |
| H19 | Verificado | El borrado de fotos requiere confirmación; pruebas de regresión de interacción y contador. |
| H20 | Verificado | El historial del equipo muestra miniaturas etiquetadas más grandes, costo y visor; pruebas de historial de equipo. |
| H21 | Verificado | La edición de costo en pt-BR preserva los centavos válidos y rechaza entrada negativa o con precisión excesiva; pruebas públicas de UI. |
| H22 | Verificado | El conteo confirmado por el servidor se actualiza automáticamente con un indicador de pendiente; pruebas de contador de fotos, sin nueva ejecución de Chromium. |
| H23 | No reproducido | Una subida fallida no cambió el modo del formulario en la ejecución anterior de Chromium. |
| H24 | Verificado | Los contadores distinguen el tipo de asistencia del tratamiento de facturación; pruebas de métricas. |
| H25 | Verificado | La edición excluye la visita editada de su propia posición; pruebas de vista previa de visita. |
| H26 | Verificado | El último monto permanece visible durante el recálculo, incluido fallo y reintento; pruebas de monto de lanzamiento. |
| H27 | Verificado | El desglose de tarifa fija incluye la cuota mensual y las piezas; pruebas de transparencia de facturación. |
| H28 | Verificado | La vista previa de visita fija evita la redacción de abono y un denominador cero; pruebas de vista previa de visita. |
| H29 | Verificado | Las explicaciones de franjas son específicas de la modalidad de facturación; pruebas de vista previa de visita. |
| H30 | Verificado | La visión general usa el estado real del cierre; pruebas de estado de cierre y ejecución previa de navegador. |
| H31 | Verificado | El mes cerrado bloquea la edición antes de entrar al formulario y usa redacción coherente; pruebas de mes cerrado. |
| H32 | No reproducido | Chromium mostró R$ 5.526,17 y envió/guardó exactamente 552617 centavos. Sin cambio de redondeo. |
| H33 | Verificado | El PDF A4 incluye el CNPJ del cliente enmascarado, el CNPJ del pagador por separado y el ID completo del contrato; pruebas de PDF, sin nueva pasada visual de impresión. |
| H34 | Verificado | El borrador de WhatsApp del cierre incluye el estado real, el número de factura conocido y el monto de piezas; pruebas de enlace de borrador, nada enviado. |
| H35 | Verificado | Los eventos de creación/corrección de factura registran actor y fecha atómicamente; pruebas de auditoría y revisión aprobada. |
| H36 | No reproducido | Chromium renderizó la ayuda completa de pago en Cierre y en el asistente entre 320–1440 px; el asistente estrecho requiere desplazamiento, no recorte. |
| H37 | Verificado | El borrador reabierto avisa cuando el total en vivo y la factura retenida difieren; pruebas de interacción de factura. |
| H38 | Parcial | Aviso, extensión y gestión de refresco transitorio están probados; el evento original de ~30 minutos no se reprodujo de extremo a extremo. |
| H39 | Verificado | El texto mezclado con dígitos ya no busca como fragmento de CNPJ; pruebas públicas de la API de historial. |
| H40 | Verificado | Las notificaciones de cierre identifican el contrato; pruebas de notificaciones. |
| H41 | Verificado | La carga de alcance ya no muestra un estado vacío falso; los fallos transitorios preservan el trabajo y los cambios de cuenta limpian el alcance. |
| H42 | Verificado | Las etiquetas de auditoría/elementos triturados traducen los códigos técnicos; auditoría previa y pruebas de UI. |
| H43 | Verificado | El asistente pagado no tiene acción siguiente; los registros pagados heredados sin facturas no solicitan registro. |
| H44 | Verificado | La UI de fotos de piezas, la ayuda y la API coinciden en 10 MB; proxy configurado para 12 MB. El endpoint genérico separado de adjuntos no está cubierto. |
| H45 | Verificado | La fila de historial etiqueta el abono como Abono; el filtro por tipo de contrato sigue independiente. |
| H46 | Verificado | La cabecera de equipos cuenta los resultados filtrados, incluido cero; pruebas de interacción de UI. |
| H47 | Verificado | Los objetivos de iconos de equipo y lanzamiento midieron 44×44 px en Chromium a 390/1440; la tabla móvil de lanzamientos aún se desplaza horizontalmente. |
| H48 | Verificado | Los valores predeterminados del contrato nuevo siguen la modalidad del contrato seleccionado; pruebas del formulario de contrato. |
| H50 | Verificado | La divulgación de la visión general persiste entre cambios de módulo en la misma sesión; Cierre permanece sin cambios; comprobación de renderizado happy-dom y diferencial. |
| H51 | No es un defecto | El supuesto correo alternativo no era un valor de cuenta generado por la aplicación, según la reconciliación previa. |
| H52 | Verificado dentro del alcance acordado | La fecha de creación de la cuenta, las sesiones propias, la revocación dirigida, la regeneración existente de recuperación de un solo uso y la integración de conflictos están probadas y revisadas. Los roles y el borrado de cuenta se excluyeron explícitamente. El acceso sin sid puede permanecer hasta el vencimiento original; el refresco se detiene de inmediato. |

Evidencia de navegador H32/H36: `/tmp/rma-h32-h36-qa/run-1796598748340/report.json`, 82/82 comprobaciones, datos sintéticos locales. El aviso de marca de tiempo de sesión nula de la revisión de integración sigue siendo trabajo de seguimiento. En esta reconciliación no se realizó merge en `main`, push, despliegue ni nueva prueba en producción.
