# Análisis de la planilla — control de horas de Casa Croissant

Auditoría técnica de [`PLANILHA DE HORAS MÉS 09.2026 CROASSANT ATENDIMENTO CONTRATO.xlsx`](../inputs/spreadsheets/PLANILHA%20DE%20HORAS%20M%C3%89S%2009.2026%20CROASSANT%20ATENDIMENTO%20CONTRATO.xlsx) realizada el **2026-11-27** sin modificar el libro de origen.

## Resumen ejecutivo

El libro registra las visitas diarias de mantenimiento industrial y la facturación mensual del contrato del cliente **Casa Croissant** (*"CONTROLE DE HORAS (CASA CROISSANT ATENDIMENTO 4 CONTRATO)"*). Entre **enero y septiembre de 2026** contiene **46 filas operativas** (**40 días hábiles facturados** y **6 entradas de ausencia/sin cargo**) que totalizan **232.73 horas** y **R$ 50,244.50** a las tarifas actualmente guardadas.

La auditoría también descubrió **5 defectos estructurales** en la planilla que justifican directamente migrar a una aplicación dedicada **Web + Android**.

---

## Metadatos del libro

| Propiedad | Valor observado |
|----------|----------------|
| Hojas | `PARÂMETROS` (tarifas y franjas), `LANÇAMENTOS` (registros diarios y totales) |
| Título interno (`LANÇAMENTOS!B2`) | `CONTROLE DE HORAS (CASA CROISSANT  ATENDIMENTO 4 CONTRATO) ` |
| Creador / última modificación por | `Usuario` / `Ronaldo Andrade` |
| Creado / última modificación | `2024-10-23T13:48:09Z` / `2026-09-30T12:09:37Z` |
| Aplicación | Microsoft Excel `16.0300` |
| Época de fecha (`workbookPr`) | **`date1904="1"`** (sistema de fechas 1904) |
| Filtro guardado (`autoFilter`) | `B6:S371` filtrado a **septiembre de 2026** (filas visibles `250–279`) |

---

## Estructura de hojas y fórmulas

### 1. `PARÂMETROS` (`B3:E5`)

Las columnas `C` y `D` están ocultas (`hidden="1"`), dejando visibles solo la etiqueta y la tarifa por hora en el uso normal.

| Fila | Etiqueta (`B`) | Inicio (`C`, oculta) | Fin (`D`, oculta) | Tarifa (`E`) |
|-----|-------------|---------------------|-------------------|------------|
| 3 | `Hora normal` | `08:00` (`0.33333...`) | `18:00` (`0.75`) | `R$ 200,00` |
| 4 | `Hora extra` | `18:00` (`0.75`) | `22:00` (`0.91666...`) | `R$ 286,00` |
| 5 | `Hora especial` | `22:00` (`0.91666...`) | `08:00` (`0.33333...`) | `R$ 330,00` |

### 2. `LANÇAMENTOS` (`B6:S371`)

Cubre los 365 días de 2026 (`2026-01-01` en la fila 7 hasta `2026-12-31` en la fila 371).

| Col | Cabecera | Visibilidad | Lógica de entrada / fórmula |
|-----|--------|------------|-----------------------|
| `B` | `DATA` | Visible | Serie `44561` (`2026-01-01` bajo la época 1904) + `=B(r-1)+1` |
| `C` | `DIA DA SEMANA` | Visible | `=TEXT(B{r},"dddd")` (nombre del día de semana en portugués) |
| `D` | `SITUAÇÃO` | Visible | Lista desplegable: `AUSÊNCIA`, `EXPEDIENTE` |
| `E` | `ENTRADA` | Visible | Hora de inicio manual (`hh:mm`) |
| `F` | `SAÍDA` | Visible | Hora de fin manual (`hh:mm`) |
| `G` | `FEZ HORÁRIO DE ALMOÇO?` | Visible | Lista desplegable: `SIM`, `NÃO` (vacío en todas las filas 2026) |
| `H` | *(sin etiqueta: duración del almuerzo)* | **Oculta** | `=IF(G{r}="SIM", 1h, 0)`: **solo presente en las filas `358:371`** |
| `I` | `FEZ HORÁRIO DE JANTA?` | Visible | Lista desplegable: `SIM`, `NÃO` (vacío en todas las filas 2026) |
| `J` | *(sin etiqueta: duración de la cena)* | **Oculta** | `=IF(I{r}="SIM", 1h, 0)` en las filas `7:371` |
| `K` | `HORAS TRABALHADAS` | **Oculta** | `=IF(F="","",MOD((F-E)-H-J,1))` |
| `L` | `HORAS NORMAIS` | Visible | `0` en `sábado`/`domingo`; en caso contrario, solapamiento con `08:00–18:00` menos `H` (gestiona `F < E`) |
| `M` | `HORAS EXTRAS` | Visible | `K` completa en `sábado`; en caso contrario, solapamiento con `18:00–22:00` menos `J` (gestiona `F < E`) |
| `N` | `HORAS ESPECIAIS` | Visible | `K` completa en `domingo`; en caso contrario, resto `K - L - M` (`22:00–08:00`) |
| `O` | `VALOR DAS HORAS NORMAIS` | Visible | `=IF(L="","",L*24*PARÂMETROS!$E$3)` |
| `P` | `VALOR DAS HORAS EXTRAS` | Visible | `=IF(M="","",M*24*PARÂMETROS!$E$4)` |
| `Q` | `VALOR DAS HORAS ESPECIAIS` | Visible | `=IF(N="","",N*24*PARÂMETROS!$E$5)` |
| `R` | `TOTAL` | Visible | `=IF(F="","",SUM(O:Q))` |
| `S` | `OBSERVAÇÕES` | Visible | Registro de servicio en texto libre, nombres de equipos, piezas y notas de desplazamiento |

La fila 5 (`L5:R5`) usa `=SUBTOTAL(9, L7:L1273)` .. `=SUBTOTAL(9, R7:R1273)`, de modo que las vistas filtradas suman solo las filas visibles.

---

## Resumen mensual 2026 observado (valores en caché del libro)

| Mes | `EXPEDIENTE` | `AUSÊNCIA` | Horas totales | Normal (`L`) | Extra (`M`) | Especial (`N`) | Total en caché (`BRL`) |
|-------|-------------:|-----------:|------------:|-------------:|------------:|--------------:|---------------------:|
| `2026-01` | 4 | 0 | `23.00 h` | `22.50 h` | `0.00 h` | `0.50 h` | `R$ 4.665,00` |
| `2026-02` | 4 | 0 | `26.33 h` | `24.75 h` | `0.00 h` | `1.58 h` | `R$ 5.472,50` |
| `2026-03` | 6 | 0 | `31.85 h` | `23.68 h` | `8.17 h` | `0.00 h` | `R$ 7.072,33` |
| `2026-04` | 3 | 4 | `7.40 h` | `5.40 h` | `2.00 h` | `0.00 h` | `R$ 1.652,00` |
| `2026-05` | 5 | 0 | `17.10 h` | `17.10 h` | `0.00 h` | `0.00 h` | `R$ 3.420,00` |
| `2026-06` | 4 | 0 | `21.42 h` | `21.08 h` | `0.33 h` | `0.00 h` | `R$ 4.312,00` |
| `2026-07` | 5 | 0 | `28.32 h` | `27.98 h` | `0.33 h` | `0.00 h` | `R$ 5.692,00` |
| `2026-08` | 5 | 2 | `50.35 h` | `29.83 h` | `7.00 h` | `13.52 h` | `R$ 12.429,17` |
| `2026-09` *(filtro activo)* | 4 | 0 | `26.97 h` | `25.38 h` | `1.58 h` | `0.00 h` | `R$ 5.529,50` |
| **Total (ene–sep 2026)** | **40** | **6** | **`232.73 h`** | **`197.72 h`** | **`19.42 h`** | **`15.60 h`** | **`R$ 50.244,50`** |

### Contexto operativo extraído de `OBSERVAÇÕES`

- **Maquinaria y sistemas atendidos:** Flowpack (`FLOUPAK` / `FLOW PACK`), laminadora (`LAMINADORA`), dosificadora (`PINGADEIRA`), formadora de croissant / To Go (`FORMADORA TO GO` / `340`), cámara frigorífica y compresores (`CÂMARA FRIA`), cámara de fermentación (`CÂMARA DE FERMENTAÇÃO`), hornos de galletas y Ramalhos (`FORNO DE BISCOITO` / `FORNO RAMALHOS`), inyectora de chocolate (`INJETORA DE CHOCOLATE`), mezcladora/laminadora `TORNADO`, modeladora de masa (`MODELADORA 02`), prensa hidráulica, lavadoras de bandejas, carros y soldadura, además de trabajo eléctrico/de iluminación/neumático.
- **Desplazamiento e inspección:** viaje de inspección de equipos fuera de la ciudad a *Galtama* (Rio Grande do Sul) el `2026-08-17` (`03:28–23:59`, `20.52 h`) y regreso el `2026-08-18` (`01:00–12:00`, `11.00 h`).
- **Piezas mencionadas en texto libre:** tornillos M6x10, disyuntor (`disjuntor`), correas de fieltro (`feltros`), ruedas giratorias (`rodízios`), correas (`esteiras`), sensor de llama/encendedor, lámparas: actualmente sin precio dentro de `OBSERVAÇÕES`.

---

## Defectos y fragilidades descubiertos

| # | Defecto | Causa técnica en el libro | Impacto en el negocio |
|---|--------|-----------------------------|-----------------|
| 1 | **Deducción de almuerzo rota** | La fórmula de la columna `H` (`=IF(G="SIM",1h,0)`) existe solo en las filas `358:371` (17–31 dic). Las filas `7:357` tienen celdas `H` vacías sin fórmula. | Elegir `"SIM"` en `FEZ HORÁRIO DE ALMOÇO?` entre enero y el 16 de diciembre resta **0 horas** y sobrefactura al cliente 1 hora. |
| 2 | **Franjas horarias ignoradas desde `PARÂMETROS`** | `L` y `M` fijan en el código `TIME(8,0,0)`, `TIME(18,0,0)` y `TIME(22,0,0)` en lugar de referenciar `PARÂMETROS!$C$3:$D$5`. | Editar las horas de inicio/fin en `PARÂMETROS` no tiene ningún efecto sobre la clasificación de horas. |
| 3 | **Mutación histórica retroactiva** | Un único `PARÂMETROS!$E$3:$E$5` global se aplica a las 365 filas a la vez. | Actualizar las tarifas por hora para una renovación de contrato altera silenciosamente meses ya facturados, obligando a copias mensuales del archivo. |
| 4 | **Riesgo de época de fecha `1904`** | El libro usa `date1904="1"`. | Copiar fechas hacia/desde libros Excel estándar de época 1900 o analizadores ingenuos desplaza cada fecha **4 años y 1 día** (`2026-09-01` aparece como `2022-09-01`). |
| 5 | **Límites de visita única / cliente único** | Una fila por día calendario (`B7:B371`), un contrato por archivo, `SUBTOTAL` extendiéndose más allá de los datos (`L7:L1273`) y fórmulas compartidas fragmentadas (`K`, `R`, `C`, `J`). | No puede registrar dos visitas separadas el mismo día, seguir múltiples clientes, poner precio a piezas de repuesto ni seguir el estado de pago. |
