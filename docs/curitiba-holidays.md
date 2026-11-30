# Curitiba holiday calendar through 2027

Seed used by the API to classify public holidays automatically. The same records are inserted idempotently on startup by `packages/backend/src/holidays.js`.

## Scope

- National holidays applicable in Brazil.
- Curitiba municipal holidays under municipal law 3.015/1967.
- Paraná has no statutory state holiday; 19 December is a commemorative date, not a holiday.
- 29 March (Aniversário de Curitiba) is **not** an official holiday.
- Carnival, Ash Wednesday and other optional days are excluded.
- The list starts with November 2026 (the month of this request) and ends in December 2027.

## Records

| Date | Holiday | Scope |
|---|---|---|
| 2026-11-02 | Finados | national |
| 2026-11-15 | Proclamação da República | national |
| 2026-11-20 | Dia Nacional de Zumbi e da Consciência Negra | national |
| 2026-12-25 | Natal | national |
| 2027-01-01 | Confraternização Universal | national |
| 2027-03-26 | Sexta-feira Santa | national |
| 2027-04-21 | Tiradentes | national |
| 2027-05-01 | Dia do Trabalho | national |
| 2027-05-27 | Corpus Christi | municipal |
| 2027-09-07 | Independência do Brasil | national |
| 2027-09-08 | Nossa Senhora da Luz dos Pinhais | municipal |
| 2027-10-12 | Nossa Senhora Aparecida | national |
| 2027-11-02 | Finados | national |
| 2027-11-15 | Proclamação da República | national |
| 2027-11-20 | Dia Nacional de Zumbi e da Consciência Negra | national |
| 2027-12-25 | Natal | national |

## Sources checked

- Federal laws 662/1949, 6.802/1980, 9.093/1995, 10.607/2002 and 14.759/2023.
- Curitiba municipal law 3.015/1967.
- Curitiba 2026 holiday decree 2.385/2025.
- Curitiba and Paraná 2027 calendar references consulted on 2026-11-29; the 2027 municipal decree was not yet published, so dates are based on the standing laws and the Easter date of 28 March 2027.
