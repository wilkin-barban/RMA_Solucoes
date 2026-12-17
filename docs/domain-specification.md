# Especificación de dominio — horas, tarifas y registro de servicios

> **Cambios planificados:** los tipos de contrato, los minutos de comida variables, la desactivación de feriados, los contratos mensuales fijos, las piezas/fotos, los estados de cobro y el historial están especificados en [`architecture-v2.md`](architecture-v2.md). Las reglas existentes siguientes siguen siendo la línea base desplegada hasta que la migración se implemente y valide.

Reglas de negocio y especificación de cálculo derivadas de [`spreadsheet-analysis.md`](spreadsheet-analysis.md) y de requisitos confirmados por el propietario (confirmados el **2026-11-27**).

Este documento define la única fuente de verdad que deben implementar las futuras aplicaciones **Web** y **Android**.

## Alcance y modelo de acceso

| Decisión | Regla confirmada |
|----------|----------------|
| Acceso del operador | **Un único operador (`Ronaldo Mendes de Andrade`)**: sin inicios de sesión multitécnico ni portal de autoservicio del cliente en la v1 |
| Soporte multicliente | Ronaldo gestiona **múltiples clientes y contratos** (empezando por *Casa Croissant*) dentro de su espacio de trabajo |
| Entrega al cliente | Compartido externo mediante el **PDF mensual de medición** generado y el **resumen por WhatsApp** |

---

## Reglas confirmadas de franjas horarias y tarifas

### 1. Clasificación del día y franjas horarias

| Tipo de día | Ventana horaria | Clasificación | Tarifa predeterminada (`BRL/h`) |
|----------|-------------|----------------|-----------------------:|
| Lunes a viernes | `08:00` – `18:00` | **Normal** (`Hora normal`) | `R$ 200,00` |
| Lunes a viernes | `18:00` – `22:00` | **Extra** (`Hora extra`) | `R$ 286,00` |
| Lunes a viernes | `22:00` – `08:00` | **Especial** (`Hora especial`) | `R$ 330,00` |
| **Sábado** | `00:00` – `24:00` (todas las horas) | **Extra** (`Hora extra`) | `R$ 286,00` |
| **Domingo** | `00:00` – `24:00` (todas las horas) | **Especial** (`Hora especial`) | `R$ 330,00` |
| **Feriados** *(confirmado)* | `00:00` – `24:00` (todas las horas) | **Especial** (`Hora especial`) | `R$ 330,00` |

> **Corrección frente a Excel:** a diferencia de la planilla, el motor de cálculo Web/Android **debe leer dinámicamente tanto los límites de las franjas horarias como las tarifas por hora** del cronograma de parámetros activo del contrato (eliminando las constantes fijas `08:00`, `18:00`, `22:00`).

### 2. Versionado de tarifas (preservación de la integridad histórica)

Cada contrato guarda **cronogramas de tarifas con fecha de vigencia** (`effective_from`, `effective_to` opcional):
- Actualizar las tarifas para un mes nuevo o una adenda del contrato crea una versión nueva desde `effective_from` en adelante.
- Los meses previamente registrados y cerrados **conservan siempre sus tarifas y totales facturados exactos**.
- Una visita que cruza la medianoche usa el cronograma vigente en su **fecha de inicio** para toda la visita, aunque un cronograma nuevo comience después de medianoche. La clasificación del día sigue, aun así, cada día calendario.

### 3. Deducciones de comida (almuerzo y cena)

Corrigiendo el defecto de la `Col H` ausente de Excel:
- **Deducción de almuerzo (`fez_almoco`):** cuando está activada en un día hábil, resta `lunch_minutes` (predeterminado `60 min`) del cubo Normal (`08:00–18:00`) (limitado a `0`).
- **Deducción de cena (`fez_janta`):** cuando está activada, resta `dinner_minutes` (predeterminado `60 min`) del cubo Extra (`18:00–22:00`) (limitado a `0`).
- **Horas netas trabajadas:** `total_minutes = gross_minutes - lunch_deducted - dinner_deducted`, y siempre preserva el invariante: `normal_minutes + extra_minutes + special_minutes == total_minutes`.

> **Nota de diseño:** al calcular lanzamientos de sábado, domingo o feriado donde `normal_minutes == 0` (o `extra_minutes == 0`), cualquier deducción de comida seleccionada debe descontarse limpiamente del cubo trabajado del día activo, para que `normal + extra + special` nunca diverja de `total_minutes`.

### 4. Turnos que cruzan la medianoche (`end_time < start_time`)

Cuando un lanzamiento cruza la medianoche (p. ej., `23:00` → `02:00`), dividir la duración entre las dos mitades calendario:
1. `[start_time, 24:00)` evaluado bajo el tipo de día de la fecha de inicio.
2. `[00:00, end_time]` evaluado bajo el tipo de día del día siguiente (importante cuando la noche del viernes cruza al sábado, o la del sábado al domingo/feriado), con un modo de paridad explícito si alguna vez se necesita coincidencia estricta con la fila única de Excel.

---

## Tipos de asistencia y flexibilidad del abono del contrato

Como las filas de abril de 2026 (`1`–`4`) usaron `AUSÊNCIA` con notas numeradas de equipo, mientras 7 de 9 meses (`Jan`, `Feb`, `Mar`, `May`, `Jun`, `Jul`, `Sep`) facturaron cada `EXPEDIENTE` desde la visita n.º 1 sin ninguna cuota de abono, el modelo de dominio evita fijar en el código un supuesto de cuota no probado:

| Estado / tipo de asistencia | Horas calculadas | Monto facturado (`R$`) | Historial de equipo conservado | Reemplaza en Excel |
|--------------------------|------------------|----------------------|------------------------|-------------------|
| `BILLED` (*Atendimento Cobrado*) | Sí (Normal / Extra / Especial) | Sí (`hours * rate`) | Sí | `EXPEDIENTE` |
| `UNBILLED_SERVICE` (*Atendimento sem Cobrança*) | Opcional / registrado internamente | `R$ 0,00` (con motivo: *Incluso no contrato*, *Garantia/Retorno*, *Sem cobrança*) | Sí | Filas `AUSÊNCIA` `1–4` de abril con notas |
| `ABSENCE` (*Ausência / Sem Atendimento*) | `0` | `R$ 0,00` | Nota opcional | Filas `AUSÊNCIA` de agosto sin notas |

**Modo de facturación del contrato (por contrato):**
- **Predeterminado:** `HOURLY_FROM_FIRST_VISIT` (coincide con el comportamiento de ene–mar, may–jul, ago–sep).
- **Configuración opcional:** `RETAINER_WITH_INCLUDED_VISITS` (cuota mensual de abono opcional + `N` visitas/horas incluidas antes de que empiece la facturación por hora), desactivado por defecto hasta confirmarlo con Ronaldo.

---

## Casos de referencia de paridad (del libro 2026)

Toda implementación futura del motor de cálculo (backend, Web y Android) debe reproducir estos casos exactos del libro:

| Fila de origen | Fecha (época `1904`) | Día | Inicio → fin | Horas netas | Normal | Extra | Especial | Total (`BRL`) | Escenario probado |
|-----------:|---------------------|-----|-------------|----------:|-------:|------:|--------:|--------------:|-----------------|
| Fila 28 | `2026-01-22` | jue | `07:30` → `12:00` | `04:30` | `04:00` | `00:00` | `00:30` | `R$ 965,00` | Madrugada (`< 08:00`) facturada como Especial |
| Fila 93 | `2026-03-28` | sáb | `08:00` → `14:00` | `06:00` | `00:00` | `06:00` | `00:00` | `R$ 1.716,00` | Sábado 100 % Extra sin importar la hora |
| Fila 96 | `2026-03-31` | mar | `16:00` → `20:10` | `04:10` | `02:00` | `02:10` | `00:00` | `R$ 1.019,67` | División entre Normal (`16:00–18:00`) + Extra (`18:00–20:10`) |
| Fila 235 | `2026-08-17` | lun | `03:28` → `23:59` | `20:31` | `10:00` | `04:00` | `06:31` | `R$ 5.294,50` | Día completo de 3 franjas (Especial temprano + Normal completo + Extra completo + Especial tardío) |
| Fila 236 | `2026-08-18` | mar | `01:00` → `12:00` | `11:00` | `04:00` | `00:00` | `07:00` | `R$ 3.110,00` | Especial temprano (`01:00–08:00`) + Normal matutino (`08:00–12:00`) |
| Fila 251 | `2026-09-02` | mié | `13:00` → `18:35` | `05:35` | `05:00` | `00:35` | `00:00` | `R$ 1.166,83` | Precisión Extra a nivel de minuto (`35/60 * 286 = 166.8333...`) |

> **Regla de redondeo de moneda:** Excel conserva la precisión completa de coma flotante por fila (`166.833333...`) y formatea visualmente a 2 decimales. La regla confirmada de la aplicación es redondear cada visita facturable a centavos (mitad hacia arriba) y después sumar los montos redondeados de las visitas para el cierre mensual. El total de referencia de septiembre de 2026 es `R$ 5.529,50`.

---

## Lista de confirmación del propietario (antes de la implementación)

- [ ] Confirmar con Ronaldo qué representó `AUSÊNCIA` en abril de 2026 (`1`–`4`) (incluido en abono fijo, retrabajo de garantía o controles sin cargo).
- [ ] Confirmar si las piezas de repuesto/materiales y los gastos de desplazamiento (`Galtama RS`, pernos, disyuntores, correas) deben tener líneas opcionales de costo/facturación adjuntas a cada orden de servicio.
- [ ] Confirmar si las pausas de comida son siempre deducciones fijas de `1h` o variables (`start_break` / `end_break`).
- [x] Calendario de feriados de Curitiba/nacionales hasta diciembre de 2027 sembrado desde `packages/backend/src/holidays.js`; ver [`curitiba-holidays.md`](curitiba-holidays.md). El aniversario de Paraná y de Curitiba no son feriados oficiales.
