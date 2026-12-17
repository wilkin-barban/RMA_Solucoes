# Informe de aceptación — facturación v2

Fecha: 2026-12-04. Alcance: auditoría funcional y de cálculos sobre el código de `main`, con clientes y contratos sintéticos en una base aislada. Producción no fue leída ni modificada durante la auditoría.

## Método

- Base `:memory:` con el mismo esquema y servidor que producción, más un servidor local de la interfaz compilada.
- Oráculo de cálculo: la planilla `inputs/spreadsheets/PLANILHA DE HORAS MÉS 09.2026 CROASSANT ATENDIMENTO CONTRATO.xlsx` (PARÂMETROS: 200/286/330 BRL; franjas 08–18 normal, 18–22 extra, 22–08 especial; sábado extra, domingo especial; almuerzo y cena de 60 min).
- Verificación por API con una implementación independiente de las reglas de la planilla (sin reutilizar el código de la aplicación).
- Recorrido visual con Chromium en 1440×1000 y 390×844.
- Evidencia: `/tmp/rma-acceptance/api.json`, `/tmp/rma-acceptance/excel-parity.txt`, `/tmp/rma-acceptance/ui-run.txt`, capturas en `/tmp/rma-acceptance/ui-1796347295367/shots/`.

## Cobertura y resultados

| Área | Verificación | Resultado |
|---|---|---|
| Cálculo por API | 30 escenarios: día hábil, almuerzo, cena, ambas, extra, especial, nocturno, sábado, domingo, feriado activo/inactivo, tarifas variables, almuerzo explícito, edición, borrado, ausencia, contrato fijo y abono con incluidas | 30/30 |
| Planilla, 40 visitas facturadas ene–sep 2026 | Reproducción exacta y comparación por mes de minutos y monto | 7/9 meses exactos; 2 con 1 centavo de diferencia explicada (ver H1) |
| Septiembre 2026 (mes filtrado de la planilla) | 4 visitas, referencia R$ 5.529,50 | Exacto, incluida cada fila |
| UI escritorio | Login, cliente (CNPJ y alta), contrato, feriado, lanzamiento con almuerzo, feriado activo/inactivo, edición, equipo, pieza y foto, cierre, factura divergente, pago, notificación y descarte, historial, papelera y restauración | 24/24 |
| UI móvil 390 px | Login, panel, lanzamientos, notificaciones, sin desborde horizontal | 4/4 |

## Hallazgos

### H1 — Diferencia de 1 centavo en marzo y julio (informativo, sin remediación)

La aplicación redondea **cada visita** a centavos (mitad hacia arriba) y suma; la planilla mantiene fracciones por fila y redondea el total mensual al mostrarlo.

- Marzo: app R$ 7.072,34 · total de la planilla R$ 7.072,33. La suma de las filas **mostradas** por la planilla da R$ 7.072,34, igual que la app.
- Julio: app R$ 5.692,01 · planilla R$ 5.692,00. Igual patrón.

No es un defecto: la regla está documentada en `docs/domain-specification.md` y es la que produce la referencia exacta de septiembre. Cambiarla para igualar el total mensual de la planilla rompería la suma de las filas. **Conclusión: conservar la regla actual**; si se desea paridad literal con el total mensual de la planilla, es una decisión de negocio, no un arreglo técnico.

### H2 — La planilla no deduce el almuerzo antes de diciembre (defecto de la planilla)

La columna oculta `H` solo tiene fórmula en las filas 358–371 (17–31 dic). Marcar «SIM» en el resto del año resta 0 horas y sobrefactura una hora. La app deduce 60 minutos y se validó contra la **intención** de la planilla (1 h), no contra esas celdas rotas. No requiere cambios en la app.

### H3 — La planilla no tiene concepto de feriado (extensión de la app)

Para un día hábil de 4 h:

- Planilla: 4 h normales = R$ 800,00.
- App con feriado activo: 4 h especiales = R$ 1.320,00.
- App con feriado desactivado: vuelve a R$ 800,00.

La diferencia es la regla de negocio pedida (feriado = hora especial) y quedó verificada visualmente: el mismo lanzamiento pasa de R$ 1.320,00 a R$ 800,00 al desactivar el feriado. No es una falla de paridad.

### H4 — La planilla no modela contratos fijos ni visitas incluidas (limitación externa)

La app se validó por su cuenta: contrato fijo con abono de R$ 500,00, dos visitas incluidas y una extra de 1 h dio R$ 700,00; contrato variable con abono de R$ 300,00 y una visita incluida dio R$ 500,00. Sin hallazgos.

### H5 — Sin defectos funcionales en los módulos recorridos

Clientes, contratos, feriados, lanzamientos, equipos, piezas y fotos, cierre, factura, pago, notificaciones, historial y papelera respondieron como se espera. El pago con factura divergente se registró y generó la notificación correspondiente, que se pudo descartar.

### H6 — Observación de arnés, no del producto

La comprobación de login falló una vez por leer la pantalla antes de que terminara de renderizar; con una espera explícita pasó de forma estable. No es un defecto de la aplicación.

## Remediaciones

No se encontraron defectos de código que remediar en este alcance. No se modificó código de producto durante la auditoría; los únicos artefactos nuevos son este informe y el documento de la auditoría.

## Conclusiones

- Los cálculos coinciden con la planilla en el 100 % de las visitas y en 7 de 9 meses; los 2 meses restantes difieren 1 centavo por una regla de redondeo documentada y consistente con las filas de la propia planilla.
- Almuerzo, cena, sábado, domingo, horario nocturno y feriados se comportan según lo especificado; el feriado se puede activar y desactivar y el cálculo se recalcula.
- El flujo operativo completo funciona de punta a punta, incluida la factura divergente, el pago, la notificación y el historial.
- El proyecto está en condiciones para cargar los clientes y contratos reales. Las limitaciones conocidas siguen siendo las externas a la app (planilla con fórmulas incompletas y sin feriados) y las ya documentadas de concurrencia multi-operador.
- Cobertura no incluida: dispositivo móvil físico, dos operadores simultáneos y migración de datos reales.
