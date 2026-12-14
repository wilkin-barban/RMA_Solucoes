# Implantação somente da API: planejamento e pré-verificação

```sh
RMA_DRY_RUN=1 scripts/deploy.sh --api-only
```

O comando acima não executa Docker, não lê o arquivo de ambiente e não altera
nada. Ele mostra o fluxo proposto para uma futura implantação. Sem
`RMA_DRY_RUN=1`, a opção inspeciona a configuração do Nginx e encerra com erro,
sem aplicar mudanças. Não retire a opção para contornar o bloqueio: sem
`--api-only`, o script mantém o comportamento de implantação da pilha inteira.

## O que ainda precisa ser comprovado

1. **A web precisa resolver o IP novo da API.** Hoje, `proxy_pass http://api:3000`
   mantém o endereço resolvido no arranque do Nginx. Se o Compose atribuir outro
   IP, a página pode continuar a carregar e mesmo assim devolver 502 em
   `/api/`. O ajuste de DNS na web é uma preparação separada e não faz parte
   deste modo. Só aceite a prova quando `/api/health` for servido pela API de
   IP novo, passando pela mesma web, sem reload.
2. **O arranque não pode executar migrações ou alterar o estado existente como
   efeito da implantação.** Hoje `openDatabase` chama `migrate`, e o servidor
   atualiza notificações ao iniciar. O caminho futuro precisa comprovar o
   comportamento de arranque e a compatibilidade da versão anterior com o
   esquema e os dados já existentes. A imagem antiga, sozinha, não prova isso.
3. **Identificar o alvo e preservar a reversão antes de recriar.** Conferir
   projeto, serviço, configuração efetiva e volumes corretos, sem imprimir
   variáveis sensíveis. Reter a imagem anterior pelo ID imutável e garantir
   uma forma de recriar somente a API com a configuração anterior, sem
   depender de `:latest`, de um prune ou de alterações na rede. Nenhuma
   restauração automática de banco de dados.
4. **Provar a reversão no Compose real.** Em ambiente descartável, verificar
   imagem B e depois A, saúde por `/api/health` via web, mesmos dados
   sintéticos e mesmos volumes, rede, identidade e alias de web/edge. Se uma
   pré-condição não puder ser avaliada, o modo deve continuar bloqueado.

O teste do script usa um Docker simulado para verificar que não há comandos
de escrita, inclusive quando a configuração aparenta usar DNS dinâmico.
O teste Docker de CI usa dois endereços e compara o upstream estático com o
dinâmico, exercitando A → B → A pela mesma web. Esse teste valida apenas a
dependência de DNS; não é um teste da implantação nem do rollback da aplicação.
