# Calendario de feriados de Curitiba hasta 2027

Semilla que usa la API para clasificar los feriados automáticamente. Los mismos registros los inserta de forma idempotente al arrancar `packages/backend/src/holidays.js`.

## Alcance

- Feriados nacionales aplicables en Brasil.
- Feriados municipales de Curitiba según la ley municipal 3.015/1967.
- Paraná no tiene feriado estadual estatutario; el 19 de diciembre es una fecha conmemorativa, no un feriado.
- El 29 de marzo (Aniversário de Curitiba) **no** es un feriado oficial.
- Carnaval, Miércoles de Ceniza y otros días opcionales quedan excluidos.
- La lista empieza en noviembre de 2026 (el mes de esta solicitud) y termina en diciembre de 2027.

## Registros

Los nombres de los feriados se conservan en su forma oficial en pt-BR, tal como se siembran.

| Fecha | Feriado | Alcance |
|---|---|---|
| 2026-11-02 | Finados | nacional |
| 2026-11-15 | Proclamação da República | nacional |
| 2026-11-20 | Dia Nacional de Zumbi e da Consciência Negra | nacional |
| 2026-12-25 | Natal | nacional |
| 2027-01-01 | Confraternização Universal | nacional |
| 2027-03-26 | Sexta-feira Santa | nacional |
| 2027-04-21 | Tiradentes | nacional |
| 2027-05-01 | Dia do Trabalho | nacional |
| 2027-05-27 | Corpus Christi | municipal |
| 2027-09-07 | Independência do Brasil | nacional |
| 2027-09-08 | Nossa Senhora da Luz dos Pinhais | municipal |
| 2027-10-12 | Nossa Senhora Aparecida | nacional |
| 2027-11-02 | Finados | nacional |
| 2027-11-15 | Proclamação da República | nacional |
| 2027-11-20 | Dia Nacional de Zumbi e da Consciência Negra | nacional |
| 2027-12-25 | Natal | nacional |

## Fuentes consultadas

- Leyes federales 662/1949, 6.802/1980, 9.093/1995, 10.607/2002 y 14.759/2023.
- Ley municipal de Curitiba 3.015/1967.
- Decreto de feriados de Curitiba 2026: 2.385/2025.
- Referencias de calendario 2027 de Curitiba y Paraná consultadas el 2026-11-29; el decreto municipal de 2027 aún no estaba publicado, así que las fechas se basan en las leyes vigentes y en la fecha de Pascua del 28 de marzo de 2027.
