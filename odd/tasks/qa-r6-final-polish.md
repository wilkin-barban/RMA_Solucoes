# QA R6 — Acabamento da Central Noturna

1. **Lixeira (R6-OBS-01):** o resumo lateral informa **LIXEIRA** na sua própria linha, sem reutilizar o contrato de outro módulo.
2. **PDF A4 (R6-OBS-03):** “Total de visitas” aparece junto de “Total de peças”. Soma só os valores por visita já gravados no fechamento, não as faixas referenciais, o fixo ou o abono. Um fechamento antigo sem valores suficientes mostra “Não disponível”; as regras de cobrança não mudaram.
3. **Histórico (R6-OBS-04):** as buscas QA16 e QA 16 dão o mesmo resultado, com comparação exata do número. O filtro por CNPJ continua funcionando.
4. **Prévia (R6-OBS-02):** uma atualização do resumo do mês é sinalizada antes de aparecer o novo contexto. O aviso de indisponibilidade fica reservado para uma resposta com erro ou sem dados. Contadores antigos não aparecem como se já estivessem atualizados.
5. **Minha conta (R6-OBS-05):** as sessões já listadas passam a mostrar “Expirada” ao chegar o vencimento, sem ação “Encerrar”. A interface não revoga sessões automaticamente.
6. **Novo cliente e contrato:** o primeiro passo verifica um CNPJ válido ao avançar mesmo sem o nome. Um cadastro ativo recebe o aviso de duplicidade; um cadastro na Lixeira recebe a orientação de restauração. Nome válido e CNPJ livre continuam obrigatórios.
7. **Fotos (R3-H03):** o visor não foi alterado. Verificação de Escape em Peças e no Histórico de peças, incluindo retorno de foco à miniatura.

A validação usa base sintética. Nenhum registro de produção, fechamento pago, cálculo ou total foi alterado. Os subtotais de visitas de R$ 5.290,67, R$ 530,00 e R$ 1.658,00 foram comparados com os totais de R$ 5.526,17, R$ 1.125,00 e R$ 2.778,00 dos três tipos de contrato.
