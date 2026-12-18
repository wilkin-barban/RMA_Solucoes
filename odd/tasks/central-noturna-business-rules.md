# Central Noturna — reglas de negocio verificadas

Esta ficha es el resumen operativo de las reglas que hoy deben considerarse verdad. Cada regla indica su origen. Si un cambio futuro altera una regla, debe actualizar esta ficha, la guía del cliente cuando el operador la necesite y la especificación OpenSpec correspondiente en el mismo PR autorizado.

## Specs

### Cálculo y previa

- **S1 — El servidor calcula:** importes, cuota, vigencias y totales se calculan en el backend. La previa usa el mismo motor que el guardado y muestra el desglose «Como este total foi calculado».
- **S2 — Bandas:** cada visita se clasifica por su fecha de inicio y sus horas entre Normal, Extra y Especial según la vigencia aplicable, el tipo de día y las franjas configuradas. Feriado y domingo tienen tratamiento especial; el sábado sigue su regla propia. Las pausas de almuerzo y cena configuradas se descuentan según el motor vigente.
- **S3 — Redondeo y suma:** el importe de cada visita se resuelve a centavos y el total mensual suma los importes ya resueltos más las piezas y el componente fijo del contrato cuando corresponda.
- **S4 — Previa estable:** la previa aparece al teclear horarios en un formulario nuevo o en edición, permanece estable sin destello y no queda una previa fantasma después de guardar. Origen: auditorías 1712H–1712I y PR #53.
- **S5 — Confirmación de duración:** una visita de más de 12 horas brutas exige confirmación expresa en la UI antes de guardarse. Origen: auditoría 1712, aceptación de Wilkin y PR #49; la guía lo documenta en su §5.7.1.

### Abono, cuota y Mensal fixo

- **S6 — Solo las visitas con cobro gastan cuota:** en un abono, las visitas `Cobrado` consumen la cuota en orden cronológico. Las visitas `Sem cobrança` y las ausencias no la consumen.
- **S7 — La incluida vale cero entera:** las primeras N visitas con cobro del mes quedan cubiertas por la cuota y su importe de horas es exactamente R$ 0,00, aunque caigan en Extra, Especial, fin de semana o feriado. No se cobra «la diferencia» de esas visitas.
- **S8 — La excedente se cobra completa:** desde la visita N+1, cada visita con cobro se calcula completa por bandas.
- **S9 — Desplazamiento de cuota:** si después se introduce una visita con cobro en una fecha anterior, cambia qué visita ocupa el lugar incluido; el resultado correcto se obtiene recalculando el mes en orden cronológico.
- **S10 — Las piezas siempre suman:** el coste de una pieza se añade aparte, también cuando su visita está incluida en la cuota.
- **S11 — Abono sin prorrateo:** el abono se cobra una vez por mes y entero, aunque el mes tenga dos vigencias. La cuota y el importe del abono viven en el contrato, no en la vigencia.
- **S12 — Mensal fixo:** la mensualidad se cobra una vez. Las visitas comprendidas se muestran como «Incluído»; un servicio que el contrato trata como extra se cobra según su regla y se suma al total. Origen de la corrección del modo oculto y del alta: PR #45; verificación de totales en las series 1712–1712J.

### Vigencias múltiples y puerta E4

- **S13 — Una historia de precios por contrato:** un contrato puede tener varias vigencias sin solape. Cada lanzamiento usa la vigencia que cubre **su fecha de inicio**; una visita que cruza medianoche no cambia a la vigencia del día siguiente.
- **S14 — Solape prohibido:** dos vigencias no pueden cubrir la misma fecha y no puede haber dos con la misma fecha de inicio. El rechazo debe ser accionable.
- **S15 — Encadenamiento de anterior abierta:** si la vigencia anterior está abierta, al crear la nueva queda cerrada el día anterior al inicio de la nueva, **traiga o no traiga la nueva su propio «Válida até»**. Origen: PR #54.
- **S16 — Fin explícito no se acorta:** si la vigencia anterior ya tiene un fin explícito que cubre la fecha de inicio de la nueva, la creación se rechaza por solape. El sistema no acorta silenciosamente un plazo que alguien fijó.
- **S17 — Huecos y edición:** crear con fin explícito puede dejar un hueco futuro, pero editar o borrar no puede dejar fechas que ya necesitan tarifa sin cobertura (`coverage_gap`).
- **S18 — Protecciones:** borrar la única vigencia está prohibido; borrar una intermedia extiende la anterior según la regla del sistema; ningún cambio de vigencia puede tocar un mes cerrado.
- **S19 — Puerta E4 al guardar:** `POST /entries` y `PUT /entries/:id` ejecutan el cálculo del propio lanzamiento dentro de la transacción. Si es `Cobrado` o excedente y su fecha no tiene vigencia, devuelven 409 `missing_rate_schedule` y **no persiste nada**. La edición rechazada deja intacto el registro original. Origen: hallazgo E4 de 1712I y PR #54.
- **S20 — Cero sin vigencia no es error:** una visita incluida en cuota, una `Sem cobrança` y una ausencia pueden guardarse a R$ 0,00 aunque su fecha no tenga vigencia.
- **S21 — Defensa en el fechamento:** una fila legada en error no puede entrar en un fechamento válido; crear o transicionar el cierre con esa condición devuelve el mismo bloqueo y el mes no avanza.

### Fechamento, factura y pago

- **S22 — DRAFT vivo:** sin cierre creado, el resumen se calcula en vivo. El DRAFT no congela importes: corregir una visita mueve el total.
- **S23 — Estados:** el flujo gobernado es DRAFT → SENT → BILLED → PAID, con reapertura solo por los caminos permitidos y eventos de trazabilidad. Las instantáneas y el histórico preservan lo ya cerrado.
- **S24 — Factura menor bloquea:** si la factura externa es menor que el total apurado, puede quedar registrada como evidencia, pero bloquea facturar y pagar. La UI muestra «Faltam R$ …» y el motivo.
- **S25 — Factura igual o mayor es oficial:** si la factura externa es igual o mayor, el documento oficial a cobrar es esa factura. La corrección de la UI que también bloqueaba la mayor llegó en el PR #50; el backend ya la trataba así desde el PR #45.
- **S26 — PDF del fechamento:** PDF empresarial A4 con logo, datos del cliente/documento, desglose y total. Por decisión de Wilkin en el PR #50, **no incluye las fotos de las piezas**.
- **S27 — Preservación histórica:** un cliente con fechamento no se borra por la UI como si fuera un registro desechable. La limpieza de datos de producción exige el procedimiento de operaciones, no un clic ordinario.

### Mascota, radar e importe tras guardar

- **S28 — Radar deliberadamente breve:** el backend entrega como máximo 3 pendencias en la lista y el total real aparte; la UI muestra «+N mais pendências». No es un bug de paginación. Origen: PR #53.
- **S29 — Radar reofrecido:** al volver a Visão geral por el menú, el radar se ofrece de nuevo sin exigir recargar la página. Las claves vistas siguen gobernando la oferta periódica.
- **S30 — Mascota sin actos simultáneos:** cada acto pasa por entrada, representación y salida hacia la pose neutra; no coexisten dos actos. Se respetan interrupciones y `prefers-reduced-motion`. La evidencia automática verificó rampas de opacidad; presenciar el fundido en el instante exacto sigue no verificado.
- **S31 — Importe sembrado tras guardar:** desde el PR #55, `POST`/`PUT` de lanzamientos devuelven `amountCents`, calculado dentro de la misma transacción que ya imponía la puerta E4. El formulario siembra la fila con ese valor final antes de recargar; la reconciliación posterior no vuelve a mostrar «…» ni «atualizando» en una fila que ya tiene importe. Una fila real en error conserva su estado y su acción de recalcular.

## Tasks

- **T1 | S1–S31 | hecho** — Consolidar las reglas verificadas y su origen.
- **T2 | S13–S21 | permanente** — Toda auditoría futura debe probar vigencias múltiples en vivo, no solo en suite.
- **T3 | S24–S27 | permanente** — No reabrir la discusión factura menor/mayor ni fotos en el PDF sin una decisión nueva y expresa de Wilkin.
- **T4 | S30 | pendiente de evidencia** — Cerrar la observación del fundido solo con grabación temporal fina o confirmación visual de Wilkin; no con capturas espaciadas.

## Log

- **L1:** Las series 1712F, 1712G, 1712H, 1712I y 1712J repitieron la matriz Por hora / Abono con incluidas / Mensal fixo / Abono con 0 incluidas con totales 4/4 exactos en las pasadas finales.
- **L2:** La auditoría 1712I demostró el fallo E4 en vivo; el PR #54 lo corrigió en la transacción de guardado y la auditoría 1712J lo re-verificó 5/5 en producción.
- **L3:** La misma 1712J verificó los dos caminos del encadenamiento: anterior con fin explícito intacta y anterior abierta cerrada automáticamente aunque la nueva trajera «Válida até».
- **L4:** La guía 2.0 explica la cuota, el encadenamiento, la ausencia de prorrateo y el bloqueo de Cobrado sin vigencia; el PDF descargado en 1712J coincide por SHA-256 con el desplegado.
