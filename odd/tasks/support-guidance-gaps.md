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

## Revalidação independente do PR #31

Critérios de aceitação no `POST /api/support/ask`, com operador autenticado e provedor simulado ativo:

- Com **Lançamentos** aberto, um total genérico de vendas recebe `scope`, não o tutorial de visitas. Registrar uma visita continua orientando a seleção de cliente, contrato e mês, o lançamento e a revisão do total.
- Com **Fechamento** aberto, perguntar se chegou um documento de fornecedor recebe `scope`. Uma divergência de valor ou pergunta de como conferir a fatura recebe orientação de revisão, sem confirmar pagamento.
- Uma pergunta exclusivamente conceitual sobre CNPJ recebe `guide`. Pedido de número armazenado, mesmo misturado com conceito, recebe `privacy`; dúvida ambígua recebe `clarify`. Nenhum desses caminhos consulta clientes/contratos ou aciona o provedor.
- As respostas dos caminhos acima têm `source: local`. A verificação usa sessão, dados e provedor sintéticos e valida motivo, conteúdo e contagem de chamadas.

RED reproduzido no head `0939bea`: os negativos dentro do módulo retornavam `guide`; o pedido misto de CNPJ recebia orientação. Variantes legítimas também caíam em `clarify`/`panel`, ou chamavam o provedor. A correção decide esses casos antes do classificador genérico, sem alterar o Prompt Mestre ou a infraestrutura de produção.

Na revisão, novos RED cobriram CRM externo, faturas de energia, edição de atendimento e pedido indireto de CNPJ. A resolução rejeita referências externas, pede esclarecimento na edição em vez de ensinar a criar e exige vínculo com o painel para orientar sobre divergência. O fluxo de uma fatura recebida com valor divergente do painel continua coberto.
