# QA reaudit R2 — observations and the holiday date

Deliver what the second audit still lists outside the five findings: the seven V2 observations, the
holiday date field the owner asked for, and the two live checks that its round could not run.

## Specs

- S1: «vamos a remediar el problema de frcha de feriados y todo lo que quede pendiente que este descrito en el informe /home/wilkin/adjuntos/Informe-QA-Central-Noturna-R2.pdf»
- S2 (R2 §3 OBS-01): «El pie de Visão geral muestra "Abono+ visitas" sin espacio antes de `+`, mientras en Parámetros aparece "Abono + visitas". Cosmético.»
- S3 (R2 §3 OBS-02): «Guardar QA5 tardó ~10 s con el botón en "Salvando…". Completá bien, pero el guardado de cliente fue lento. Anotar si se repite.» R2 §6: «Investigar por qué guardar un cliente tardó ~10 s una vez; si se repite, mostrar progreso y evitar doble clic.»
- S4 (R2 §3 OBS-03): «El aviso de "fecha de otro mes" habla de falta de vigência, no de otro mes. Al poner 30/11/2026 la previa dice "O cálculo não foi concluído. Não há vigência de tarifas para 2026-11-30; cadastre uma vigência que cubra a data da visita e tente novamente."; no menciona que la fecha pertenece a otro mes.»
- S5 (R2 §3 OBS-04): «La previa de edición dice "visitas cobradas: 5" incluyendo la propia visita. El valor no se duplica, pero el conteo del contexto incluye la visita que se está editando.»
- S6 (R2 §3 OBS-05): «El formulario de fatura no tiene campo de vencimiento y el de pago no tiene campo de fecha. El vencimiento se deriva (emisión + 30 días del plazo del contrato) y la fecha de pago es la del día de ejecución. No hay forma de registrar un vencimiento o una fecha de pago distintos.»
- S7 (R2 §3 OBS-06): «El formulario "Novo atendimento" sigue visible en Lançamentos con el mes en SENT. No se intentó guardar nada por esa vía; el bloqueo H31 se verificó en el botón Editar y en el panel Peças. Queda sin probar si el formulario lateral permite guardar con el mes cerrado.»
- S8 (R2 §3 OBS-07): «La descarga directa del PDF A4 (blob) no se disparó en dos intentos; el artefacto se guardó imprimiendo la página del visor. El "Baixar PDF interno" de Histórico sí descargó en los tres meses. No se pudo distinguir si es limitación de la herramienta o del panel; no se registra como defecto del panel.»
- S9 (R2 §3, no verificados): H26 «la columna Valor de Lançamentos mostraba "…" tras subir fotos» y H36 «texto de ayuda del pago manual cortado en pantalla» no se pudieron re-verificar en vivo porque los tres cierres quedaron PAID.

## Tasks

- T1 | S1 | Holiday date reads DD/MM/YYYY, from a shared field also used by the invoice and payment dates | inline | pending.
- T2 | S2 | "Abono + visitas" with its space in Visão geral | inline | pending.
- T3 | S3 | Client save: cause of the ~10 s wait, progress and no duplicate submit | inline | pending.
- T4 | S4 | Preview notice names the other month | inline | pending.
- T5 | S5 | Edit preview does not count the edited visit | inline | pending.
- T6 | S6 | Due date on the invoice form and date on the payment form | inline | pending.
- T7 | S7 | Closed month blocks the side "Novo atendimento" form too | inline | pending.
- T8 | S8 | A4 download path proven or explained | inline | pending.
- T9 | S9 | H26 and H36 re-verified against a non-paid closing | inline | pending.
- T10 | Full build, OpenAPI and suite | inline | pending.

## Log

- L1: The request above, verbatim.
- L2: R2 §3 read in full: the table still lists H05, H32, H33, H02 and V2-H08 (delivered in `fix/qa-r2-remaining`), the seven V2-OBS rows, and H26/H36 as not verifiable live that round. §6 prioritises OBS-06, OBS-05, OBS-03, OBS-04, OBS-01, OBS-02, OBS-07 and H26/H36 in that order.
