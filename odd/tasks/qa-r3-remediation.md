# QA reaudit R3 — nine findings on Central Noturna

Deliver what the third audit reports as new or partially closed, in the owner's order. Publishing and
deployment stay separate decisions until asked.

## Specs

- S1: «Te paso el informe de la tercera auditoría QA del panel Central Noturna. …Quiero que corrijas lo que queda, en este orden:» (the nine items below, plus «El informe trae el detalle de cada uno en la sección 3 y el cómo hacerlo en la sección 6. Léelo completo antes de empezar.»)
- S2 (R3-H01): «El botón "Excluir vigência" borra la vigência más reciente, no la línea que se clicó. Tiene que borrar la vigência de la fila clicada. Por este defecto tuve que recrear el contrato por hora de QA7.» §6: «El botón debe eliminar la vigência de la línea clicada, no la más reciente/abierta. Revisar el handler de borrado (parece resolver por vigencia activa en vez de por id de la fila) y añadir una prueba automática: con 2 vigências, borrar la más antigua y verificar que la más reciente sigue existiendo.»
- S3 (R3-H06): «El campo de valor del pago descarta la coma brasileña: escribir "5525,17" se convierte en "552517". Tiene que aceptar la coma, como ya hace el total de la factura, y redondear el valor interno a dos decimales (ahora arrastra "5526.169921875").» §6: revisar también los demás campos numéricos de dinero para el mismo artefacto.
- S4 (R3-H02): «La selección de contrato se comparte entre Visão geral y Parâmetros: elegir en una cambia la otra. Cada módulo tiene que recordar su propio contrato seleccionado.» §6: separar la selección; si fuera global, decirlo en la interfaz.
- S5 (R3-H04): «La miniatura de la foto grande (8,76 MB) nunca muestra la previa, queda en "Carregando foto…" aunque la foto sí está guardada. Tiene que generar la miniatura.»
- S6 (R3-H03): «Escape no siempre cierra el visor de fotos. Tiene que cerrarlo siempre, como hace el botón "Fechar".»
- S7 (R3-H05): «El subtítulo del desglose "Como este total foi calculado" dice "Abono, faixas e cada visita…" en todas las modalidades. Tiene que variar según la modalidad (Por hora, Mensal fixo, Abono).»
- S8 (R3-H07): «Los contratos fijos de la v1 y la v2 no generaron aviso de "Contrato sem fechamento" para 11/2026, los demás sí. Confirma si es intencional; si no, inclúyelos en el aviso.»
- S9 (R3-H08): «El campo Mes del paso 1 del "Fechamento assistido" muestra "December 2026" en inglés. Tiene que usar el mismo campo 12/2026 en pt-BR del resto del panel.»
- S10 (H47): «La "✕" de excluir lanzamiento mide unos 38×42 px. Súbela a 44×44 px como mínimo.»

## Tasks

- T1 | S2 | Excluir vigência removes the clicked row | inline | pending.
- T2 | S3 | Payment amount reads the pt-BR comma and rounds to cents | inline | pending.
- T3 | S4 | Each module keeps its own contract selection | inline | pending.
- T4 | S5 | Large photo thumbnails render | inline | pending.
- T5 | S6 | Escape always closes the photo viewer | inline | pending.
- T6 | S7 | Breakdown subtitle follows the modality | inline | pending.
- T7 | S8 | Fixed contracts get the missing-closing notice (or the omission is explained) | inline | pending.
- T8 | S9 | Closing wizard month reads MM/AAAA | inline | pending.
- T9 | S10 | Entry delete button is at least 44×44 | inline | pending.
- T10 | Build, OpenAPI, suite and the R3 evidence | inline | pending.

## Log

- L1: The owner's request above, verbatim in S1-S10.
- L2: The R3 report was read in full (20 pages, §3 details and §6 fixes). Its §2 confirms the previous round closed live (13 of 14 pending verified, H26 and H36 verified for the first time, OBS-02 not reproduced). New in R3: two medium (R3-H01, R3-H06) and six low (R3-H02..R3-H05, R3-H07, R3-H08), plus H47 measured again at ~38×42 px on the entry delete button.
