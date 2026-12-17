# RMA Soluções — Arquitectura de facturación y operaciones v2

**Estado:** arquitectura y plan de implementación propuestos. No se ha cambiado código para este documento.
**Propietario:** Ronaldo (único administrador y propietario). No hay un segundo operador ni modelo de roles en esta versión.
**Fuentes:** implementación actual, `docs/domain-specification.md`, `docs/spreadsheet-analysis.md` y las respuestas de Ronaldo recogidas en este documento.

## 1. Cambio de producto

La aplicación actual es una calculadora mensual de factura por horas. La aplicación objetivo es el **libro interno de contratos, servicios, piezas y cobro** del operador:

- Receita Federal emite la factura oficial.
- RMA no envía una factura al cliente.
- RMA calcula y registra el monto esperado, guarda la referencia de la factura externa y permite al operador comparar ambos.
- El PDF es un documento interno de cobro/control, no una factura fiscal.
- El pago se registra manualmente cuando se recibe el PIX.

## 2. Decisiones confirmadas

| Tema | Decisión |
|---|---|
| Contrato mensual fijo | La cuota mensual cubre **visitas ordinarias ilimitadas**. Los servicios extra y las piezas pueden añadirse por separado; cada lanzamiento de contrato fijo usa un tratamiento explícito `INCLUDED`/`EXTRA`. |
| Contrato variable | Mantener el abono mensual opcional con visitas incluidas, fusionado con la facturación por hora en un único tipo `VARIABLE`. |
| Pago | Solo pago completo. La fecha de vencimiento es la fecha de emisión de la factura externa de Receita Federal + los días de plazo de pago configurables del contrato (predeterminado 30). El total de la aplicación debe coincidir con el total de la factura externa. El CNPJ del pagador del PIX bancario se verifica contra el CNPJ del cliente. |
| Roles | Sin roles. Ronaldo es el único administrador y propietario. |
| Piezas | Las piezas pertenecen a máquinas y no pueden existir sin un lanzamiento de servicio. Máximo 5 fotos «antes» y 5 fotos «después». Solo fotos, cada una hasta 10 MB. |
| Feriados | Automáticos desde el calendario de feriados, con una opción del administrador para desactivar un feriado. |
| Excel | El libro es solo un oráculo de paridad; los meses históricos no se importan en esta fase. La aplicación debe reproducir sus cálculos y pasar las pruebas de paridad. |

## 3. Vocabulario de dominio

Los términos de dominio se conservan en pt-BR, tal como aparecen en el panel:

- **Cliente:** empresa que recibe el servicio.
- **Contrato Fixo:** la cuota mensual cubre las visitas ordinarias; los extras se cobran por separado.
- **Contrato Variável:** facturación por hora con abono mensual opcional y visitas incluidas.
- **Lançamento:** una visita de servicio o servicio extra en un mes.
- **Peça:** pieza de repuesto instalada durante un lançamento, con costo y fotos antes/después.
- **Cobrança:** el monto mensual cerrado de un contrato, pendiente o pagado.
- **Fatura externa:** el documento oficial emitido por Receita Federal, referenciado en la aplicación pero no generado por ella.
- **Histórico:** consulta y gestión de clientes, contratos, meses y cobros.

## 4. Modelo de contrato

### 4.1 Tipos finales

```text
FIXED_MONTHLY  -> cuota mensual fija; visitas ordinarias incluidas
VARIABLE       -> por hora; abono opcional con visitas incluidas
```

Los dos modos actuales migran a `VARIABLE`:

| Modo actual | Tipo nuevo |
|---|---|
| `HOURLY_FROM_FIRST_VISIT` | `VARIABLE`, cuota de abono 0, visitas incluidas 0 |
| `RETAINER_WITH_INCLUDED_VISITS` | `VARIABLE`, cuota de abono y visitas incluidas preservadas |

Un contrato fijo sigue necesitando cronogramas de tarifas solo cuando un servicio/hora extra debe cotizarse.

### 4.2 Contrato fijo y extras

Las visitas mensuales fijas están incluidas. Un lançamento bajo un contrato fijo debe decir si es:

- **Incluido en la cuota mensual** (predeterminado para visitas ordinarias).
- **Servicio extra cobrado por separado.**

La aplicación no debe adivinar. El operador elige el tratamiento de cargo al crear/editar el lançamento.

```text
cuota mensual fija
+ servicios extra
+ horas extra cuando aplique
+ piezas
= total esperado de la factura
```

### 4.3 Contrato variable

```text
cuota de abono (si está configurada)
+ visitas facturables después de las visitas incluidas
+ piezas
= total esperado de la factura
```

Cuando el abono no está configurado, cada visita facturable se calcula por horas. La lógica existente de cuota de visitas permanece para contratos con visitas incluidas. Los clientes de la API pueden enviar `contractType: "VARIABLE"` con `includedVisits` y `retainerFeeCents` opcionales; las entradas heredadas `billingMode` siguen admitidas. En el formulario de actualización unificado, los valores de abono omitidos se conservan.

## 5. Lanzamientos

### 5.1 Pausas de comida variables

Reemplazar la deducción fija del cronograma por minutos por lanzamiento:

- `lunch_minutes` y `dinner_minutes` en `service_entries`.
- Cuando se elige «Almoço», mostrar la entrada de hora/minuto y exigir una duración positiva.
- Cuando se elige «Comida/Janta», mostrar la misma entrada.
- Si no se elige una comida, su deducción es cero.
- El cálculo resta los minutos específicos del lanzamiento y después limita al tiempo trabajado.
- Preservar `normal + extra + special = net worked minutes`.
- Las duraciones de comida del cronograma de tarifas pasan a ser solo sugerencias/valores predeterminados de UI; no deben sobrescribir el lanzamiento.

Migración: para meses abiertos, los lanzamientos existentes `lunch=1`/`dinner=1` se completan desde el cronograma de tarifas aplicable; las instantáneas cerradas quedan intactas.

### 5.2 Feriados

- El calendario de feriados es la fuente de verdad.
- En la fecha del lanzamiento, si existe un feriado, mostrar el nombre del feriado y marcarlo como feriado automáticamente.
- Si la fecha no es feriado, no mostrar un selector de feriado.
- El backend valida la fecha contra el calendario.
- El administrador puede desactivar o reactivar un feriado individual; los feriados desactivados no clasifican una fecha como especial. La API usa `PATCH /api/holidays/:date` con `{ "enabled": false }` o `{ "enabled": true }`, y `GET /api/holidays` incluye `enabled`.
- La vista previa/creación/actualización de lanzamiento rechaza `holiday: true` cuando la fecha no es un feriado de calendario habilitado, con `invalid_holiday`. Los lanzamientos que cruzan la medianoche aplican cada fecha de calendario habilitada a sus propios minutos.
- Las instantáneas históricas no se recalculan.

### 5.3 Servicios extra y piezas

- Los contratos fijos tienen un tratamiento explícito `INCLUDED`/`EXTRA`.
- Las piezas siempre son cobrables y están vinculadas a un lanzamiento, un cliente y una máquina.
- El costo de la pieza es manual y se copia a la instantánea de cobro.
- Nada de precios de piezas inventados.

## 6. Piezas y máquinas

La tabla existente `equipments` sigue siendo el catálogo de máquinas. Las piezas son un concepto separado.

```text
parts
  id
  client_id
  entry_id          NOT NULL  (una pieza no puede existir sin un lançamento)
  equipment_id      NOT NULL  (máquina que recibió la pieza)
  name
  cost_cents
  notes
  created_at
  updated_at

part_photos
  id
  part_id
  kind              BEFORE | AFTER
  filename
  content_type
  stored_path
  created_at
```

Reglas:

- Como máximo 5 fotos `BEFORE` y 5 `AFTER` por pieza.
- Solo se aceptan tipos de contenido de imagen; validar los bytes reales y la extensión.
- Cada foto debe tener como máximo 10 MB.
- Las fotos se guardan de forma privada y se sirven solo por rutas autenticadas.
- Una pieza no puede crearse ni guardarse sin un lanzamiento de servicio.
- Una pieza está vinculada a un cliente, una máquina y un lanzamiento.
- El historial de la máquina debe mostrar piezas y fotos.
- Borrar un lanzamiento que tiene piezas debe exigir confirmación explícita y debe bloquearse una vez cerrado el mes.
- El costo de la pieza se incluye en el total esperado de la factura.

## 7. Cobro y pago

Reemplazar el ciclo de vida de factura al cliente por:

```text
ABIERTO  -> aún no cerrado; editable
PENDENTE -> cerrado; monto congelado; en espera de pago completo (rojo)
PAGO     -> pago completo recibido (verde)
```

- `ABIERTO` no es un estado de pago; significa que el mes aún no se ha cerrado.
- Cerrar un mes congela la instantánea de cálculo y crea un cargo `PENDENTE`.
- El operador marca un cargo como `PAGO` manualmente después de recibir el PIX.
- El pago es solo completo; sin pago parcial en esta versión.
- Guardar `closed_at`, `due_date`, `paid_at`, `paid_by`, `payer_cnpj`, `pix_reference`, `paid_amount_cents` y la nota de pago.
- Un pago manual debe coincidir con el monto esperado completo y con el CNPJ del cliente antes de poder marcar un cargo como pagado. Una discrepancia se rechaza o se reconcilia explícitamente con un motivo de auditoría.
- `payment_term_days` pertenece al contrato (predeterminado 30).
- `due_date` es **fecha de emisión de la factura externa + payment_term_days**, no fecha de cierre + 30.
- La fecha de emisión de la factura externa la registra el administrador cuando se recibe la factura de Receita Federal.
- Reabrir un cargo pagado/cerrado exige un motivo explícito y se audita.
- Los estados heredados se asignan así:

| Heredado | Nuevo |
|---|---|
| `DRAFT` | `ABIERTO` |
| `SENT` | `PENDENTE` |
| `BILLED` | `PENDENTE` |
| `PAID` | `PAGO` |

### 7.1 Reconciliación de la factura externa

La factura oficial la emite Receita Federal. La aplicación debe guardar, por cargo:

- número de factura externa;
- total de factura externa;
- fecha de emisión;
- notas opcionales.

Para un cierre congelado, `PUT /api/closings/:id/invoice` acepta `{ "number", "totalCents", "issuedAt" }` y devuelve la fecha de vencimiento y la diferencia contra el total congelado. `GET /api/closings` y `GET /api/closings/:id` devuelven la referencia guardada y la reconciliación actual; mientras está reabierto, la diferencia no está disponible hasta que el mes se congele de nuevo. Las instantáneas congeladas inválidas se rechazan con `invalid_closing_snapshot`.

Cada registro o corrección exitosa de factura escribe un evento distinto del historial del cierre con el actor autenticado y la marca de tiempo en la misma transacción que la actualización de la factura. Las escrituras rechazadas dejan ambos sin cambios. El detalle del cierre expone el ID del actor y su nombre legible actual; los eventos heredados quedan sin actor y no se completan retroactivamente. Los eventos de factura conservan el estado actual por compatibilidad de esquema heredado, pero no son transiciones de estado en la UI.

La aplicación debe mostrar una **diferencia** cuando `calculated_total_cents != invoice_total_cents`. La diferencia es un aviso de reconciliación, no un recálculo automático. El operador decide qué corregir.

### 7.2 PDF interno

El PDF pasa a ser **«Espelho interno de cobrança»**:

- control interno para Ronaldo;
- nunca presentado como factura fiscal;
- puede compartirse por WhatsApp si el operador lo elige;
- incluye contrato, cliente, CNPJ, mes, visitas, horas, extras, piezas, totales y estado de pago;
- sin acción «enviar al cliente» y sin entrega automática.

## 8. Datos del cliente

Añadir:

- `cnpj` (normalizado, dígitos verificadores validados; **obligatorio para todos los clientes nuevos**; los clientes heredados sin uno se marcan hasta completarlo);
- nombre y teléfono de contacto opcionales, si ya se conocen;
- plazos de pago (`payment_term_days`, predeterminado 30);
- nada de datos de dirección o contacto inventados.

El CNPJ aparece en la tarjeta del cliente, el historial, el cargo y el PDF interno.

## 9. Módulo de historial

Nuevo módulo **Histórico** para el administrador:

- Buscar por cliente, CNPJ y contrato.
- Filtrar por año, mes, tipo de contrato y estado de pago.
- Una fila por contrato/mes con:
  - cliente;
  - tipo de contrato;
  - total calculado;
  - número/total de factura externa;
  - fecha de vencimiento;
  - estado de pago (rojo/verde);
  - fecha de pago.
- Acciones:
  - abrir el mes/cargo;
  - descargar el PDF interno;
  - compartir por WhatsApp;
  - marcar como pagado (completo);
  - reabrir con motivo y auditoría;
  - ver el historial de cliente/máquina/pieza.

El `Fechamento` actual por contrato sigue siendo la pantalla de trabajo del mes actual. `Histórico` es la vista global y filtrable de archivo y gestión de cobro.

## 10. Notificaciones

Alcance inicial: centro de notificaciones dentro de la aplicación, sin roles.

Reglas del trabajo diario:

- Cargo `PENDENTE` con `due_date` en el pasado: «Pagamento pendente há mais de 30 dias».
- Contrato sin cierre del mes anterior después de su día de cierre configurado: «Contrato sem fechamento».
- Cargo cerrado e impago: recordatorio a medida que se acerca la fecha de vencimiento.
- El total de la factura externa difiere del total calculado: notificación de reconciliación.

Cada notificación tiene:

- tipo;
- contrato/cliente/mes;
- fecha de creación;
- estado leído/descartado;
- clave de deduplicación.

Más adelante, la misma notificación puede entregarse por el bot de Telegram existente. No se requiere notificación externa en la primera versión.

## 11. Resumen del modelo de datos

### `clients`

```text
+ cnpj
+ contact_name (opcional)
+ contact_phone (opcional)
+ payment_term_days (predeterminado 30)
```

### `contracts`

```text
+ type: FIXED_MONTHLY | VARIABLE
+ monthly_fee_cents (fijo)
+ included_visits (variable)
+ abono_fee_cents (variable)
+ payment_term_days
+ closing_day (opcional)
```

### `service_entries`

```text
+ lunch_minutes
+ dinner_minutes
+ charge_treatment: INCLUDED | EXTRA (contratos fijos)
+ feriado resuelto desde el calendario
```

### `monthly_closings`

```text
+ status: ABIERTO | PENDENTE | PAGO
+ closed_at
+ due_date
+ paid_at
+ paid_by
+ total_cents
+ invoice_number
+ invoice_total_cents
+ invoice_issued_at
+ payment_note
```

### Tablas nuevas

```text
parts (con vínculo directo entry_id)
part_photos
notifications
```

`entry_materials` sigue heredada/de solo lectura; las piezas nuevas con precio se vinculan directamente a los lanzamientos de servicio mediante `parts.entry_id`.

## 12. Impacto en la API

- Contratos: campos nuevos de tipo/cuota mensual/abono.
- Clientes: CNPJ y plazos de pago.
- Lanzamientos: minutos de comida, tratamiento de cargo de contrato fijo, feriado validado, vinculación de piezas.
- Piezas: endpoints CRUD y de subida de fotos.
- Cierres: cerrar, marcar pagado, reabrir, reconciliación de factura.
- Historial: listado filtrado de contrato/mes.
- Notificaciones: listar, leer, descartar; programador interno.
- PDF: documento interno de cobro.
- Actualizaciones de OpenAPI/Zod/contracts en el mismo cambio que cada endpoint.

## 13. Impacto en la UI

Los nombres de módulo se conservan en pt-BR, tal como aparecen en el panel:

- **Visão geral:** totales pendientes/pagados, alertas de vencimiento, atajos al historial.
- **Lançamentos:** duración variable de comida, chip automático de feriado, selector/costo de pieza, interruptor de extra de contrato fijo.
- **Equipamentos:** catálogo de máquinas + piezas con fotos antes/después.
- **Parâmetros:** CNPJ, contrato fijo/variable, cuota mensual, abono, plazos de pago, habilitar/deshabilitar feriados.
- **Fechamento:** cerrar el mes, estados pendiente/pagado, referencia de factura, PDF interno, compartir por WhatsApp.
- **Histórico:** archivo global de cliente/contrato/mes y gestión de pagos.
- **Lixeira:** preservar el historial financiero y las piezas; sin purga destructiva de cargos históricos.
- **Ajuda:** reemplazar todas las explicaciones de «fatura», «enviar ao cliente» y «DRAFT/SENT/BILLED» por el modelo nuevo.
- **Asistentes:** actualizar los flujos de cliente/contrato, lanzamiento y cierre.

## 14. Reglas de migración

1. Solo migraciones aditivas; sin reescritura destructiva de tablas.
2. Preservar cada `snapshot_json` existente de meses cerrados.
3. Recalcular solo meses abiertos; los meses cerrados conservan los valores antiguos.
4. Completar los minutos de comida desde el cronograma de tarifas aplicable a cada lanzamiento abierto.
5. Migrar los modos de contrato a `VARIABLE`; crear `FIXED_MONTHLY` solo para registros nuevos.
6. Asignar los estados de cierre como se definió arriba; conservar un evento de auditoría del estado heredado.
7. Mantener legibles los PDF antiguos; los PDF nuevos usan la plantilla interna nueva.
8. Hacer copia de seguridad de la base de datos antes de la migración.
9. Verificar contra el libro Excel antes de aceptar la migración.

## 15. Plan TDD estricto

Ninguna implementación empieza sin una prueba que falle.

### Pruebas de cálculo

- Almuerzo elegido con 37 minutos deduce exactamente 37 minutos.
- Cena elegida con 25 minutos deduce exactamente 25 minutos.
- Ninguna comida elegida deduce cero.
- Los minutos mayores que el tiempo trabajado se limitan con seguridad y preservan el invariante de minutos.
- La fecha feriado es especial automáticamente; el feriado desactivado no lo es.
- Una fecha no feriado no puede enviarse como feriado.
- Contrato fijo: visita ordinaria incluida; el servicio extra suma al total.
- Contrato variable: los modos por hora y abono preservan la paridad actual.
- El costo de la pieza se añade exactamente una vez y se copia a la instantánea.
- La discrepancia del total de la factura externa se informa.

### Pruebas de API y datos

- Normalización del CNPJ/validación del dígito verificador.
- Migración del tipo de contrato y preservación de la instantánea cerrada.
- Migración de minutos de comida.
- El pago exige el monto completo; transiciones pendiente/pagado; auditoría de reapertura.
- Deduplicación de notificaciones y regla de 30 días.
- Filtros y permisos del historial.
- La pieza no puede existir sin lanzamiento; vinculación lanzamiento/equipo/cliente.
- Límites de 5 fotos antes + 5 después; rechazo por MIME y 10 MB.

### Pruebas de paridad con Excel

- Usar los casos de enero–septiembre de 2026 del libro como fixtures.
- Reproducir las seis filas de paridad documentadas y los totales mensuales.
- Comparar minutos normal/extra/especial y el monto redondeado por visita.
- Añadir una regresión cada vez que cambie una regla de negocio.

### Comprobaciones de UI

- Pruebas de componentes donde el arnés happy-dom existente las admita.
- QA en navegador de escritorio/móvil para contratos fijo/variable, entradas de comida, chip de feriado, piezas/fotos, colores pendiente/pagado, filtros de historial y PDF.
- Sin errores de consola, sin desborde, comprobaciones de teclado/foco.

## 16. Fases de entrega

### Fase 0 — Decisiones y fixtures

- Confirmar la regla de extras del contrato fijo.
- Congelar los fixtures de paridad con Excel.
- Añadir documentos de arquitectura/tareas.

### Fase 1 — Esquema y migraciones

- CNPJ de clientes.
- Tipos de contrato y campos fijos.
- Minutos de comida y tratamiento de cargo del lanzamiento.
- Estado de cierre/campos de pago/factura.
- Piezas con vínculos directos a lanzamientos y fotos.
- Pruebas de migración aditiva/idempotente.

### Fase 2 — Cálculo/API

- Totales variable y fijo.
- Minutos de comida, validación de feriados.
- Reconciliación de la factura externa.
- Costos de piezas.
- Actualizaciones de OpenAPI/Zod.
- Pruebas estrictas RED→GREEN.

### Fase 3 — UI principal

- Lanzamientos, Parámetros, Cierre, Visión general.
- Módulo de historial.
- PDF interno y texto de ayuda.
- Pruebas de componentes/navegador.

### Fase 4 — Piezas/fotos

- CRUD, subidas, límites, validación MIME/bytes, historial de máquina.
- Vínculo transaccional a lanzamientos.
- Verificación de almacenamiento/copia de seguridad.

### Fase 5 — Notificaciones

- Centro de notificaciones dentro de la aplicación.
- Programador diario.
- Reglas de vencimiento/vencido/sin cerrar.
- Entrega opcional por Telegram más adelante.

### Fase 6 — Migración y versión

- Copiar la base de datos de producción y ejecutar en seco.
- Comparar totales con Excel.
- Revisión nativa por corte de alto riesgo.
- Desplegar, verificar, documentar.

## 17. Decisiones abiertas

Estos son los únicos puntos que aún necesitan una respuesta explícita:

1. Resuelto: tratamiento explícito `INCLUDED`/`EXTRA`, predeterminado `INCLUDED` para visitas ordinarias. El operador decide los extras al crear el lançamento.
2. Confirmado: la cuota mensual fija cubre **visitas ordinarias ilimitadas**.
3. ¿Puede reactivarse más adelante un feriado desactivado? Recomendación: sí, por feriado, con auditoría.
4. Confirmado: la fecha de vencimiento es **fecha de emisión de la factura externa + días de plazo de pago configurables**; el administrador define el plazo en el contrato. El CNPJ del pagador del PIX debe coincidir con el CNPJ del cliente.
5. Resuelto: «Edinaldo» fue un error de nombre; es Ronaldo, el mismo único administrador. Sin cambios de usuario ni de roles.
6. Resuelto: cada pieza requiere una máquina y un lançamento; borrar un lançamento con piezas se bloquea después del cierre.
7. Resuelto: Excel es solo un oráculo de paridad; sin importación histórica en esta fase. Las importaciones futuras requieren una migración validada separada.

## 18. Riesgos

- **Migración de datos:** los cambios de contrato y de estado de cierre afectan el historial financiero. La preservación de instantáneas y las copias de seguridad son obligatorias.
- **Doble facturación:** las visitas fijas incluidas frente a los servicios extra deben ser explícitas; en caso contrario, la aplicación puede cobrar dos veces u omitir un cargo.
- **Discrepancia de factura:** la factura externa de la RF puede incluir impuestos, descuentos o redondeos no representados en la aplicación; la reconciliación es una pantalla obligatoria, no un supuesto automático.
- **Fotos:** el malware, los archivos sobredimensionados y el agotamiento del almacenamiento exigen validación y límites estrictos.
- **Notificaciones:** un trabajo programado perdido no debe perder alertas; se requieren deduplicación y un centro visible dentro de la aplicación.
- **Sin roles:** una única cuenta de administrador significa que cualquier operador tiene acceso completo. Esto se acepta por ahora; la auditoría sigue siendo importante.
