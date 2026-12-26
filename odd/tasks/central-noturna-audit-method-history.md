# Central Noturna — método de auditoría e historia QA

## Specs

- **S1 — Auditoría viva, no solo suite:** una entrega se considera lista solo tras una pasada en el panel real posterior al último despliegue que la afecte. La suite puede estar verde y aun así fallar la experiencia o una ruta de persistencia, como ocurrió con E4.
- **S2 — Datos ficticios identificables:** se crea una serie QA nueva, con nombre inequívoco `QA FICTÍCIO RMA <serie> … – NÃO FATURAR`, CNPJ ficticios y una máquina por cliente cuando el caso lo requiere. La serie se crea en el entorno desechable, no en producción (regla del 26/12/2026, ver el punto permanente y L4). No se tocan clientes reales ni series anteriores salvo orden expresa.
- **S3 — Esperado antes que observado:** los totales se calculan a mano antes de mirar el panel y se comparan al centavo. La matriz mínima cubre Por hora, Abono con visitas incluidas, Mensal fixo y Abono con 0 visitas incluidas.
- **S4 — No cerrar el ciclo salvo guion expreso:** una auditoría ordinaria no cierra, factura ni paga fuera de lo que su propio guion autorice. Si crea datos, los deja inventariados en el informe.
- **S5 — Veredictos honestos:** cada punto es PASS, FAIL o INCONCLUSO. Lo no verificado se enumera con el motivo y no se convierte en PASS por ausencia de fallos visibles.
- **S6 — Re-verificar lo anterior:** cada pasada repite los hallazgos anteriores, el área tocada por el último arreglo y los puntos permanentes. Una remediación puede introducir la regresión siguiente.
- **S7 — Guía incluida:** si cambia una regla, se comprueba que la guía la explica en lenguaje sencillo; si falta, se corrige y se regenera en el mismo PR autorizado, verificando el PDF realmente servido o descargado.

## Punto permanente: vigencias múltiples

Pedido expresamente por Wilkin el 17/12/2026. **Toda** auditoría o informe futuro debe comprobar en vivo, con cliente QA ficticio.

**Entorno (regla fijada por Wilkin el 26/12/2026):** la batería se corre contra el entorno desechable; producción queda fuera de toda batería que cree datos. Si excepcionalmente una comprobación exigiera producción, retirar lo creado es parte obligada de la misma auditoría y queda inventariado en su informe: ninguna serie QA queda en producción al cerrar la pasada.

1. Segunda vigencia a mitad de mes con tarifas distintas; cada lanzamiento usa la vigencia de su fecha.
2. En abono con dos vigencias, solo cambian las excedentes; el abono se cobra una vez y entero.
3. Una vigencia solapada se rechaza con mensaje accionable.
4. Día sin vigencia: Cobrado se bloquea sin persistir; incluida, Sem cobrança y ausencia quedan a R$ 0,00.
5. La anterior abierta se cierra sola el día anterior, traiga o no «Válida até» la nueva.
6. Una anterior con fin explícito que cubre la fecha nueva se rechaza sin acortarse.
7. La única vigencia no se puede borrar y un mes cerrado no se puede alterar mediante vigencias.

## Historia resumida del ciclo

| Etapa | Qué aportó | Veredicto o cierre |
|---|---|---|
| QA v5–v7, 09/12/2026 | Tres pasadas completas sobre cálculo, formularios, PDF, papelera y mensajes; cada una re-verificó la anterior. | «Apto con reservas» en las tres. Informes `Informe-QA-Central-Noturna-R5/R6/R7.pdf` y detalle en el archivo QA histórico. |
| QA v8, 14/12/2026 | Suporte y mascota, 7 medios y 16 bajos. | «Apto con reservas»; PR #34 corrigió los medios y los bajos seguros. |
| QA v9 de diseño, 15/12/2026 | Tokens, botones, densidad, estados deshabilitados y legibilidad. | «No apto en estética / apto con reservas graves en uso»; PR #36 rehízo el sistema visual gobernado. |
| PR #35 y #37–#46 | Señalamiento y animaciones de la mascota, scrollbar, pie del chat, Minha Conta, guía, mensajes únicos, factura/Mensal fixo y PDF empresarial. | Mergeados y desplegados por puertas separadas entre el 15 y el 17/12. |
| PR #47 | README y documentación técnica en español, capturas y demo ficticios. | Mergeado el 17/12, sin despliegue por ser solo documentación. |
| Auditoría 1612 | Informe externo y verificación propia: CNPJ, dinero, contexto y mascota. | Base de los PR #48 y #49. |
| Auditoría 1712 | Totales 4/4 y 15 hallazgos de uso y estados. | Base de los PR #49 y #50. |
| 1712F | Serie final tras la primera gran remediación. | Cálculos 4/4; no listo por contexto, guardados, pieza, PDF y guía desactualizada. |
| 1712G | Reauditoría tras PR #51. | Totales 4/4; guía lista; reservas menores N1–N5. |
| 1712H | Pasada tras PR #52. | Totales 4/4; H1 previa en formulario nuevo y H2 radar. |
| 1712I | Primera pasada viva completa de vigencias múltiples tras PR #53. | Previa/destello, radar y E1–E3/E5 PASS; E4 FAIL y matiz de encadenamiento. |
| 1712J | Re-verificación tras PR #54. | **APTO PARA ENTREGA**; único hallazgo cosmético bajo del importe transitorio. |

## Qué corrigió cada PR del ciclo final

| PR | Corrección principal | Merge / despliegue registrado |
|---|---|---|
| #48 | Validación monetaria que nombra el campo, «Retomar cadastro», CNPJ alfanumérico, limpieza de contexto y ajustes de mascota de la auditoría 1612. | Merge `f3a7d10`; desplegado con etiquetas `20261217T083603Z`. |
| #49 | Tecleo monetario `1.500,00`, PDF DRAFT con feedback, «Baixar foto», contexto sin arrastre, confirmación UI para visitas >12 h y diálogo honesto de equipos. | Merge `2675f9a`; desplegado con `20261217T110754Z`. |
| #50 | La factura mayor vuelve a ser oficial también en la UI; un solo tratamiento menor/igual/mayor; la mascota navega solo por menú seguro; guía sincronizada; sin fotos de piezas en el PDF por decisión de Wilkin. | Merge `04e3a3d`; desplegado con `20261217T145208Z`. |
| #51 | Contexto único al recargar, feedback de guardado, Peças visible y con grabación explicada, PDF A4 probado, búsqueda en Parâmetros y guía 2.0 rehecha. | Merge `998225f`; desplegado con `20261217T184648Z`. |
| #52 | N1–N5: radar y recordatorios de la mascota, previa sin fantasma, asistente con valores de contrato, máquina única preseleccionada y «Novo contrato» separado tras editar. | Merge `dc58e6c`; desplegado con `20261217T210144Z`. |
| #53 | Previa al teclear en formulario nuevo, destello eliminado estabilizando el payload e idempotencia, radar reofrecido con total, transiciones de mascota por fases y guía de 26 páginas con cuota/vigencias. | Merge `f12b081`; desplegado con `20261217T233024Z`. |
| #54 | Puerta E4 dentro de la transacción de guardado y encadenamiento de anterior abierta con o sin «Válida até» en la nueva; guía §3.3 corregida. | Merge `17994de`; desplegado con `20261218T004314Z`. |
| #55 | El guardado devuelve `amountCents`; la fila nace con su importe final y no vuelve a «…»/«atualizando» al reconciliar. | Merge `192ee9e`; desplegado con `20261218T140741Z`. |

## Evidencia que debe citarse

- Informes en el espacio de documentos de Wilkin: `Informe-Auditoria-RMA-Central-Noturna-2026-12-17.pdf`, `Informe-Reauditoria-RMA-2026-12-17.pdf`, `Informe-Auditoria-Post52-RMA-2026-12-17.pdf`, `Informe-Auditoria-Post53-RMA-2026-12-17.pdf` e `Informe-Auditoria-Post54-RMA-2026-12-18.pdf`, con sus fuentes Markdown.
- La guía verificada en 1712J: 26 páginas y SHA-256 `d3fcad4cc77daf1062fddfe3ef8d1b6192b553699859814f17c731c1e821793f`.
- Backups previos de despliegue y manifiestos de limpieza citados en `central-noturna-data-cleanups-backups.md`.

## Tasks

- **T1 | S1–S7 | hecho** — Consolidar método e historia.
- **T2 | Punto permanente | obligatorio** — Incluir la batería completa de vigencias en la próxima auditoría, aunque el cambio auditado no toque tarifas. Se corre en el entorno desechable; producción solo en el caso excepcional del punto permanente, con limpieza dentro de la misma auditoría.
- **T3 | S5 | permanente** — No declarar «100 %» sin pasada viva posterior al último despliegue y sin enumerar lo no verificado.
- **T4 | S4 | permanente** — La limpieza de una serie QA ajena o heredada es una operación separada y autorizada, no parte silenciosa de la auditoría. Excepción fijada el 26/12/2026: lo que la propia batería cree en producción en el caso excepcional del punto permanente se retira dentro de la misma auditoría.

## Log

- **L1:** La lección central del ciclo es que un informe externo no se hereda: cada hallazgo se contrasta contra la regla pretendida, el código y el panel. Una reauditoría llegó a celebrar como correcto el bloqueo de la factura mayor, que era precisamente el defecto.
- **L2:** E4 demuestra por qué la pasada viva es obligatoria: la suite conocía el 409 en cálculo, pero las rutas de persistencia no calculaban el propio lanzamiento y la fila se guardaba en error.
- **L3:** La auditoría 1712J duró 10 minutos medidos en producción (07:04–07:15 -03 del 18/12/2026) y cerró la serie base 4/4, E4 5/5 y encadenamiento en ambos caminos.
- **L4:** El 26/12/2026 Wilkin fijó el entorno de las baterías que crean datos: al entorno desechable, con producción fuera de ellas. La batería de vigencias se venía corriendo a mano por el panel contra producción — no era ningún job — y dejó dos clientes QA ficticios que hubo que retirar ese mismo día con una limpieza dedicada (backup `~/archivo-seguro/rma-data/20261226T140828Z`); el cliente de esa mañana era de las propias pruebas de Wilkin. Desde esta constancia, la batería corre en el desechable y, en el caso excepcional de producción, la limpieza de lo creado es parte de la misma auditoría (punto permanente, T2 y T4 actualizados; la spec viva `central-noturna-quality-audit` dice lo mismo).
