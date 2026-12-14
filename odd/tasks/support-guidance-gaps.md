# R8 — Orientación de la mascota: brechas de catálogo

**Origen:** aceptación v1 del Prompt Mestre (2026-12-14). Tres preguntas caían al fallback genérico en `/api/support/ask`.

## Causa raíz

El clasificador de intención cerraba el alcance (`intent === 'other'`) **antes** de consultar el catálogo del módulo. No era un problema del texto de las guías ni de `conversationPlan`, que ya resolvía estos casos.

Un primer test apuntó a `conversationPlan` y pasó 4/4 con el código sin cambios: **no reproducía el defecto y se descartó**. El RED válido se hizo contra el endpoint real con el servidor sintético.

## RED (6 fallos, exit 1)

- visita sin cliente, contrato, mês ni total;
- discrepancia sin orientación de Fechamento ni fatura;
- CNPJ general sin explicación;
- pedido de CNPJ de un cliente sin negación explícita (caía al fallback).

## GREEN (29 comprobaciones, exit 0)

- guías `entries`, `closing` y `account` enriquecidas;
- ruteo por tema del módulo antes del cierre de alcance;
- un pedido de valor va a la negación de privacidad, nunca a la guía;
- variantes pt-BR: general (`por que`, `para que serve`, `o que é`), pedido directo (`qual é`, `me passe`, `mostre`), indirecto (`preciso do número`) y falsos positivos.

## Un defecto introducido y corregido en el proceso

La primera regla enrutaba `account` con `/cnpj/i`: el pedido «Qual é o CNPJ do cliente Alfa» recibía la explicación del propósito. La regresión lo marcó en rojo; se separó el pedido de valor.

## Límites

- El build del `site` (`astro build`) falla **también en `main`** en este host: preexistente, no de este cambio. El CI del repositorio sí lo ejecuta.
- No se ejecutó contra DeepSeek real: toda la verificación es contrato y servidor sintético.

## Archivos

- `packages/backend/src/services/support.js` — guías.
- `packages/backend/src/routes/support.js` — ruteo y protección.
- `scripts/test-ask-guidance.sh` — aceptación por el endpoint real.
