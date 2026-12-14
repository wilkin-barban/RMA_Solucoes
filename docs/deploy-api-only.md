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

1. **A web precisa resolver o IP novo da API.** Na versão anterior, `proxy_pass http://api:3000`
   mantém o endereço resolvido no arranque do Nginx. Se o Compose atribuir outro
   IP, a página pode continuar a carregar e mesmo assim devolver 502 em
   `/api/`. O ajuste de DNS na web deste PR é uma preparação separada e não
   faz parte da execução de `--api-only`. O Nginx consulta o DNS interno do
   Docker com cache de 5 s e espera até 2 s pela resolução, sem permitir que
   o cliente escolha o destino. A URI, a query, os cabeçalhos encaminhados
   e o timeout de leitura permanecem iguais. Ver
   [Nginx: proxy_pass](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_pass),
   [Nginx: resolver](https://nginx.org/en/docs/http/ngx_http_core_module.html#resolver)
   e [DNS do Docker](https://docs.docker.com/engine/network/#dns-services).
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

## Adoção em duas etapas

1. Em uma janela de manutenção autorizada à parte, implantar a imagem **web**
   com o DNS dinâmico, preservando a configuração de rede e o alias do edge.
   Conferir a identidade da API antes e depois (ela não deve ser recriada),
   a saúde pela borda e `/app/`. Reverter somente a web se a verificação
   falhar. Não realizar essa etapa com `--api-only`.
2. Só habilitar a implantação somente da API após as outras pré-condições,
   o teste de Compose real e nova autorização. Uma recriação de API ainda
   pode interromper conexões e gerar 502 enquanto a API inicia ou enquanto
   o cache conserva o IP anterior; DNS dinâmico permite a reconexão, não
   promete ausência de interrupção.

## Testes e limites

O teste do script usa um Docker simulado para verificar que não há comandos
de escrita, inclusive quando a configuração aparenta usar DNS dinâmico.
O teste Docker de CI usa dois endereços e compara o upstream estático com o
dinâmico, exercitando A → B → A pela mesma web. Esse teste valida apenas a
dependência de DNS usando os arquivos reais de Nginx (versão anterior e candidata); não é um teste da implantação nem do rollback da aplicação.
