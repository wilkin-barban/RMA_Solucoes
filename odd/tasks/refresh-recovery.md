# RMA refresh recovery

Work locally; publish in reviewed main slices and deploy only after final green CI.

## Specs

- S1: «Ampliar el alcance a la renovación del servidor» — «Diseñar una recuperación que permita reintentar sin reutilizar a ciegas la credencial, con pruebas nuevas y revisión del alcance. El tramo no se publica mientras tanto.»

- S2: «Pedir un nuevo inicio de sesión» — «Alcance menor: hacer atómica la rotación, corregir el login sin almacenamiento y conservar la reautenticación ante incertidumbre o falta de Web Locks.»

## Tasks

- T1 | S1 | Define safe atomic recovery contract and compatibility | commit pending
- T2 | S1–S2 | Implement and verify server and browser behavior against the agreed contract | commit pending
- T3 | S1 | Native review and integrate into the existing release sequence | commit pending

## Log

- L1: «Ampliar el alcance a la renovación del servidor»
- L2: «Pedir un nuevo inicio de sesión».
- Review `review-41b1d96211a705b1` was abandoned by Wilkin (`operator_disposition`); no approval or publication inferred. Candidate `3b10065` is preserved.
