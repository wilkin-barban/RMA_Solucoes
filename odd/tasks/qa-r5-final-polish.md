# R5: ajustes finais da Central Noturna

Base: merge do PR #3 (`b68b75a`). Os testes deste ajuste usam apenas clientes, visitas e fotos sintéticos em banco isolado.

1. **Mês:** colar `102026` produz `10/2026` e aplica o mês de uma vez. Colar `10/2026` ou digitar continua funcionando. Um mês impossível recebe aviso no campo; entradas e resumos não consultam um mês incompleto.
2. **Máquina em Peças:** a verificação do fechamento tem um estado de espera explícito; o seletor e as máquinas vinculadas ficam habilitados quando a edição é permitida. Mês fechado continua somente leitura.
3. **Assistente:** o primeiro passo indica o nome ou CNPJ a corrigir junto ao campo, move o foco e mantém o que foi preenchido.
4. **Fotos no histórico:** miniaturas de até 180 × 96 px, com quebra de linha e sem rolagem horizontal na largura móvel verificada. O arquivo original continua acessível pelo visor.
5. **CNPJ reservado:** clientes recuperáveis na Lixeira continuam titulares do CNPJ. O primeiro passo consulta a API sem gravar nada e orienta restaurar o cadastro. As rotas de criação e edição conferem novamente no momento da escrita. Uma restauração antiga continua verificando se já há um titular ativo. Não há migração, purga ou alterações em registros existentes.
6. **Escape:** fecha o visor em Peças e no Histórico de peças e restaura o foco à miniatura. Nenhuma mudança no código do visor.

## Verificação

- `npm run check`: compilação, OpenAPI e 824 testes aprovados.
- Web compilada com API e SQLite isolados: seis cenários em Chromium (1440 × 900) e WebKit (390 × 844). A colagem nativa foi exercitada em Chromium; no WebKit o evento foi simulado. Escape foi enviado pelo teclado em ambos.
- Os três totais dos cenários sintéticos permaneceram R$ 5.526,17, R$ 1.125,00 e R$ 2.778,00. Não houve alteração na lógica de cálculo, faturamento ou pagamento.
- A disponibilização depende de API e web compatíveis. Em uma atualização futura, publique a API com `/api/clients/cnpj-check` antes de ativar o pacote web. O navegador antigo continua interoperando com a API nova.
