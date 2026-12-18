# Central Noturna Business Rules Specification

## Purpose

Definir las reglas de dinero y de flujo que Central Noturna ha verificado en producción hasta el PR #55: cálculo por bandas, abono y cuota, vigencias, puerta de vigencia, fechamento, factura externa, mascota/radar e importe mostrado tras guardar.

## Requirements

### Requirement: Cálculo por bandas y previa

El backend MUST calcular cada visita según la vigencia de su fecha de inicio, el tipo de día, las franjas y las pausas configuradas. La previa MUST usar el mismo motor que el guardado y MUST aparecer de forma estable al teclear horarios, sin destello ni previa fantasma tras guardar.

#### Scenario: Visita de más de 12 horas brutas

- GIVEN una visita cuya duración bruta supera 12 horas
- WHEN el operador intenta guardarla
- THEN la interfaz exige una confirmación expresa
- AND no la guarda antes de esa confirmación

### Requirement: Cuota del abono

Solo las visitas con cobro MUST consumir la cuota del abono, en orden cronológico. Las primeras N MUST valer R$ 0,00 enteras en concepto de horas; las excedentes MUST cobrarse completas por bandas. Las piezas MUST sumarse aparte incluso en visitas incluidas.

#### Scenario: Quinta visita con cuota de cuatro

- GIVEN un abono con cuatro visitas incluidas y cuatro visitas con cobro ya lanzadas
- WHEN se guarda la quinta visita con cobro y una pieza
- THEN las horas de la quinta se cobran completas
- AND el coste de la pieza se suma además del abono y de la visita

#### Scenario: Visita sin cobro

- GIVEN una visita `Sem cobrança` o una ausencia
- WHEN se calcula el mes
- THEN su importe es R$ 0,00
- AND no consume ninguna visita incluida

### Requirement: Abono y Mensal fixo sin prorrateo oculto

El abono MUST cobrarse una sola vez por mes y entero aunque existan dos vigencias. La mensualidad fija MUST cobrarse una vez; las visitas comprendidas MUST mostrarse como incluidas y los servicios extra MUST seguir su regla propia.

#### Scenario: Dos vigencias en un mes de abono

- GIVEN un contrato de abono con dos vigencias en el mismo mes
- WHEN se calcula el cierre
- THEN el abono aparece una sola vez por su importe completo
- AND solo las visitas excedentes cambian por la nueva tarifa

### Requirement: Vigencias sin solape y encadenamiento

Un contrato MUST NOT tener vigencias solapadas ni dos vigencias con la misma fecha de inicio. Si la anterior está abierta, crear una nueva MUST cerrar la anterior el día anterior, traiga o no la nueva «Válida até». Si la anterior tiene un fin explícito que cubre la nueva fecha, el sistema MUST rechazar por solape y MUST NOT acortar ese fin.

#### Scenario: Anterior abierta y nueva con fin explícito

- GIVEN una vigencia abierta desde el día 1
- WHEN se crea otra desde el día 16 con «Válida até» el día 31
- THEN la primera queda cerrada el día 15
- AND la segunda queda registrada con su fin explícito

#### Scenario: Única vigencia

- GIVEN un contrato con una sola vigencia
- WHEN se intenta borrarla
- THEN el sistema rechaza la operación
- AND la vigencia permanece intacta

### Requirement: Puerta de vigencia al persistir

La creación y la edición de un lanzamiento MUST ejecutar su cálculo dentro de la transacción de guardado. Una visita Cobrado o excedente sin vigencia para su fecha MUST rechazarse con `missing_rate_schedule` y MUST NOT persistir ningún cambio.

#### Scenario: Cobrado sin vigencia

- GIVEN una fecha sin vigencia aplicable
- WHEN el operador guarda una visita Cobrado
- THEN el servidor responde 409
- AND el formulario conserva lo tecleado
- AND la visita no existe tras recargar

#### Scenario: Edición hacia una fecha sin vigencia

- GIVEN una visita válida ya guardada
- WHEN su edición la mueve a una fecha sin vigencia
- THEN la edición se rechaza
- AND la visita original conserva fecha e importe

#### Scenario: Cero válido sin vigencia

- GIVEN una visita incluida, `Sem cobrança` o una ausencia en fecha sin vigencia
- WHEN se guarda
- THEN el sistema la acepta por R$ 0,00
- AND no la marca como error de cálculo

### Requirement: Fechamento y factura externa

El fechamento MUST seguir DRAFT → SENT → BILLED → PAID por las transiciones permitidas. Una factura externa menor que el total apurado MUST bloquear facturar y pagar; una factura igual o mayor MUST tratarse como documento oficial.

#### Scenario: Factura menor

- GIVEN un total apurado mayor que la factura registrada
- WHEN el operador intenta facturar o pagar
- THEN el sistema bloquea la transición
- AND muestra cuánto falta

#### Scenario: Factura mayor

- GIVEN una factura externa mayor que el total apurado
- WHEN el operador la registra correctamente
- THEN esa factura es el documento oficial del fechamento

### Requirement: Radar, mascota e importe tras guardar

El radar MUST mostrar como máximo tres pendencias y el total real por separado. La mascota MUST NOT ejecutar dos actos simultáneos. Tras guardar un lanzamiento, la respuesta MUST incluir el importe calculado y la fila MUST mostrar ese valor final sin volver a un marcador transitorio durante la reconciliación.

#### Scenario: Guardado correcto

- GIVEN una visita válida recién guardada
- WHEN la lista se recarga y reconcilia
- THEN la fila conserva el importe devuelto por el guardado
- AND no muestra «…» ni «atualizando» por carecer de valor
