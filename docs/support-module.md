# Suporte e mascote

**Auditoria R8:** use o [roteiro de testes de Suporte e da mascote](qa-r8-support-mascot.md) para validar o módulo sem alterar dados de produção.

O módulo está no painel autenticado da Central Noturna. O site público não foi alterado. O contato técnico mostra o e-mail público e aponta para a [página inicial do portfólio profissional de Wilkin](https://wilkinbarban.duckdns.org/), separado do contato comercial. O guia vem de `docs/central-noturna-guia-primeiros-passos.pdf`: a API responde com o arquivo, não com a página da SPA. Após a transferência, o painel mostra os primeiros 12 caracteres do SHA-256 como revisão do arquivo.

## Habilitação

1. Sem configuração adicional, o contato e o PDF continuam disponíveis. A engrenagem não aparece e os controles de **Soporte → Mascote** ficam bloqueados enquanto não houver chave/modelo validado e IA ativada. Não há chamadas automáticas a DeepSeek.
2. O operador da infraestrutura define `SUPPORT_ADMIN_IDS` com IDs reais de usuários autorizados, separados por vírgula, e `SUPPORT_MASTER_KEY` com **32 bytes aleatórios codificados em Base64**, mantidos fora da base, do repositório e dos logs. Não reutilizar o JWT secret. A configuração fica invisível para os outros usuários.
3. Numa sessão nova do administrador, em **Suporte → Configurar DeepSeek**, confirmar a senha atual e apresentar a chave. O servidor valida o provedor e lista modelos, testa texto com uma pergunta fixa e visão com uma imagem sintética. Depois de salvar, **Ativar IA** é uma ação separada, com confirmação de senha. Nenhuma chave é lida de volta.
4. Para desativar, usar **Desativar IA**. Para revogar o segredo local, **Remover chave** e revogar a chave na conta DeepSeek quando aplicável. Uma troca de chave abortada não afeta a configuração anterior. Uma troca da chave mestra requer nova configuração antes de reativar o acesso. Não imprimir a configuração interpolada do Compose nem anexar arquivos de segredos a diagnósticos.

Se o acesso administrativo ainda não estiver provisionado ou se a sessão não tiver permissão, a seção **DeepSeek** informa que a configuração não está disponível. Habilitar o assistente para um administrador não ativa a IA nem instala uma credencial de provedor.

A prova de configuração expira em 5 minutos e pertence à sessão que forneceu a chave. Após expiração ou reinício do processo, é preciso testar novamente. A chave do provedor é cifrada com AES-256-GCM; o serviço não precisa abrir quaisquer registros operacionais para gerar respostas.

Em **3. Testar modelo**, acompanhe o resultado no cartão de cada prova. A interface mostra se está em andamento, se passou e qual resposta reconheceu (**OK** ou **AZUL**); em caso de falha indica o motivo conhecido. Uma cor incorreta reconhecida aparece como resposta, mas não aprova a prova. A interface não mostra texto livre do provedor nem detalhes internos. Se a solicitação de imagem for recusada, confira a compatibilidade do modelo selecionado. Os dois testes continuam obrigatórios.

## Limites do piloto

- Perguntas guiadas por tela, em português do Brasil, respondidas pelo catálogo local do painel. O modelo é usado apenas na demonstração administrativa de texto e visão. A demonstração visual é uma captura **fictícia**; não há upload livre de arquivos, captura da tela do operador ou histórico persistente. Esses controles evitam enviar dados privados ao provedor.
- Os lembretes da mascote usam projeções locais, sem encaminhá-las à IA. Não atualiza nem descarta avisos, não consulta registros brutos e não tem ferramentas de escrita. Novas consultas precisam de escopo e contrato próprios.
- Pix fica fora da mascote. Ler um comprovante não comprova liquidação e não muda estado de fechamento.
- Para introduzir a funcionalidade em produção, confirmar responsável autorizado, revisar visualmente as capturas do PDF e executar prova real de texto e visão com dados fictícios e credencial dedicada. Não usar registros e comprovantes reais para testes. Não publicar ou ativar a IA como parte de um teste local.

## Validação

As provas em navegador real rodam no job `e2e` do CI a cada push/PR para `main` e também podem ser executadas localmente; antes, instale o Chromium com `npx playwright install chromium`. São duas configurações, e as duas fazem parte da prova: `npm run test:e2e` (mascote: movimento, apontamento, tutorial e viewport móvel 390×844) e `npx playwright test --config playwright.support.config.mjs` (versões do Prompt Mestre e chat com provedor simulado, em portas próprias). Os servidores são sintéticos e locais; nada chega ao DeepSeek. Essas provas são independentes de `npm run check`.

Usar o Node 22.23.4 do CI:

```sh
npm ci
npm run check
node --test packages/backend/test/support.test.mjs packages/web/test/support.test.mjs
```

No navegador, em base sintética, confirmar download e ausência da mascote sem IA, configuração administrativa, texto, visão, Escape, posição, interruptor pessoal e acesso móvel. Simular o provedor para as provas administrativas repetíveis; uma resposta simulada não valida as credenciais nem o comportamento de DeepSeek real. O chat em si não depende do provedor.

## Consultas da operação e lembretes

- Em **Visão geral**, **Lançamentos** ou **Fechamento**, pergunte no chat **O que falta neste mês?** para ver o próximo passo do cliente, contrato e mês selecionados. O atalho **Abrir Fechamento** de um lembrete mantém esse contexto; não envia para conferência e não altera o estado.
- Em **Lançamentos**, abra **Peças** ou clique em **Editar** na visita e pergunte no chat por que não consegue editar ou anexar fotos. A mascote diferencia mês bloqueado, fechamento pago, falta de máquina vinculada e falta de peça para anexar a foto. Quando essas causas não explicam o impedimento, ela pede para conferir o erro do formulário.
- Os lembretes aparecem no painel como balões discretos, sem áudio, sem roubar foco e sem alterar notificações. A mesma combinação de contexto e estado é avisada uma vez por sessão, com pelo menos 45 segundos entre avisos. O contexto é reavaliado ao mudar de seleção e, enquanto a tela está visível, até uma vez por minuto. Não aparecem com a mascote oculta, em segundo plano ou sobre diálogos de confirmação.
- As consultas operacionais e os avisos são locais; na interface, ficam disponíveis somente enquanto a mascote está habilitada. O endpoint autenticado devolve somente códigos operacionais e valida o vínculo entre cliente, contrato, mês e lançamento; não retorna nomes, valores, fotos ou outros registros crus.

## Radar, guia visual e diagnóstico

- **Radar de pendências:** em **Visão geral**, a mascote pode mostrar até três próximos passos. A ordem é fechamento enviado a conferir, tarifa vigente que acaba em até sete dias (sem sucessora que cubra o dia seguinte), faturado a conferir e rascunho. O radar não avisa de vencimento contratual nem comprova crédito. Cada item abre o contrato/mês correspondente, sem alterar registros. Um aviso não se repete na mesma sessão; itens resolvidos saem na próxima consulta, ao trocar de módulo ou em até um minuto com a aba visível.
- **Mostre onde:** pergunte no módulo atual onde fica o controle, mencionando o nome ou a função. Se a mascote oferecer localizar depois de explicar o assunto, responda «Onde fica?». Em **Fechamento**, aponta para **Abrir PDF A4** ou **Criar rascunho**; em **Lançamentos**, para **Novo atendimento**; em **Parâmetros**, para **Tarifas por vigência**. O destaque só aparece para o controle registrado, único, visível e disponível nesse contexto. A mascote se aproxima de um lado livre e aponta, sem clicar nem guardar a posição da orientação. Ao cancelar ou perder o alvo, retorna à posição pessoal. Com movimento reduzido não há animação de deslocamento; se não houver espaço, o controle é apenas destacado. Se não estiver disponível, ela explica sem apontar para outro controle. Escape encerra o destaque; nenhuma ação do formulário é executada.
- **Diagnóstico de PDF e fotos:** pergunte no chat no módulo da falha (por exemplo, «Por que o PDF não abre?»). Se houver código local correspondente e recente, a UI acrescenta a dica específica; nada é enviado a provedor nenhum. O diagnóstico não é reaproveitado fora do contexto nem após 15 minutos.
- **Componentes do cálculo:** pergunte no chat de **Lançamentos**, com a visita aberta em **Editar** ou **Peças**, algo como «Por que esta visita deu R$ 1.020,00?». A resposta é local: minutos por faixa, tarifa da vigência aplicada, minutos trabalhados, se a visita está incluída no abono, feriado e peças daquela visita. Usa o cálculo congelado quando o mês saiu do rascunho. Nada disso vai para o provedor e nada é alterado.
- `GET /api/support/radar` usa a autorização existente do painel e devolve somente códigos, identificadores internos para navegação, mês e fim de vigência quando aplicável. O cliente não envia identificadores ao consultar o radar; não há consultas genéricas.
- `POST /api/support/conversation` também serve projeções locais: a pendência do mês, os impedimentos de uma visita e os componentes do cálculo da visita selecionada. Essas respostas são rotuladas **Consulta do painel** e trazem apenas o registro autorizado do escopo atual; o provedor não participa delas.

## Como a mascote conversa e recebe um nome

- A saudação usa apenas o primeiro nome do perfil autenticado. Se o perfil não informar um nome utilizável, a mascote diz «Oi!» sem exibir e-mail ou identificador. Ela usa português do Brasil, com tom próximo e orientações sobre a tela atual. As respostas da IA têm a mesma instrução de idioma e tom.
- Em **Suporte → Mascote**, o convite para dar um nome aparece ocasionalmente apenas se a mascote estiver ativa, sem interromper tarefas. O interruptor **Ativar mascote** e o campo **Nome da mascote** são as únicas preferências.
- **Salvar nome** altera apenas a preferência da mascote para aquele operador naquele navegador. O nome não é sincronizado entre dispositivos. Nem o nome do operador nem o da mascote vai para DeepSeek. Não há alteração em clientes, contratos ou demais registros.

## Conversar com a mascote

Clique no manômetro para abrir só a conversa e escreva em **Sua pergunta**. A janela acompanha a mascote ao arrastar ou mover com as setas e muda de lado perto das bordas. Não há caixa de ferramentas nem seletor de tela: use o chat na tela onde surgiu a dúvida. O radar espontâneo permanece quando ativado. A configuração de DeepSeek continua em Soporte. O clique direito no manômetro leva a **Soporte**.

- Assuntos reconhecidos incluem contratos, feriados e tarifas em **Parâmetros**; novo cliente em **Visão geral**; cadastro e histórico de equipamentos; visitas e fotos; rascunho, PDF, fatura e conferência; filtros de **Histórico**; restauração e auditoria em **Lixeira**; sessões em **Minha conta**; guia e contato em **Soporte**. Uma pergunta ambígua ou fora do catálogo recebe um pedido de esclarecimento, sem enviar nada ao modelo. Perguntar explicitamente o que é possível fazer na tela continua mostrando uma orientação geral.
- Cada resposta identifica a fonte: **Consulta do painel** quando o servidor leu o contexto real de trabalho, ou **Guia local** para orientação fixa, esclarecimento, privacidade e respostas do catálogo. O chat **não** usa texto do modelo: o provedor fica atrás de **Suporte → Configurar DeepSeek** e das provas de texto e visão do administrador. A opção destacada pela guia visual não é executada pela mascote.
- Exemplo em **Fechamento**: escreva «Como tiro o PDF?». A resposta é em português; uma pergunta em espanhol também é respondida em português. Em seguida, «Sim» ou «Onde fica?» pede à mascote que destaque **Abrir PDF A4**. O destaque usa o mesmo alvo registrado de **Mostre onde**; não clica e só aparece se o botão válido estiver presente. Quando perguntado o que falta no mês, o servidor consulta diretamente o estado autorizado da seleção, sem IA.
- Até seis interações ficam visíveis em memória no navegador. Fechar o painel, trocar tela, cliente, contrato, mês, visita ou sessão descarta o contexto anterior. O servidor guarda temporariamente apenas o assunto e o alvo permitido, isolados por sessão/contexto; o encadeamento expira após cinco minutos sem interação.
- As conversas do painel não chegam ao provedor: a resposta sai do catálogo revisado e do contexto autorizado. Na configuração administrativa, o provedor recebe apenas a pergunta fixa da prova e a imagem sintética, nunca texto digitado, nomes, histórico bruto, IDs ou estados privados. Perguntas com dados sensíveis reconhecíveis são recusadas sem mostrá-los na conversa. Consultas de dados continuam locais e de leitura; a mascote não executa mudanças. Sem IA habilitada, a conversa fica indisponível. Um provedor indisponível não altera o chat: a resposta catalogada é servida do mesmo modo e não existe fallback de modelo a declarar. Não envia arquivos nem Pix.

### Catálogo de controles do painel

O catálogo em `packages/web/src/modules/support-controls.mjs` explica ações dos nove módulos autenticados e da navegação. Cada entrada descreve o que o controle faz e quando usá-lo, em português, com termos de busca em espanhol. Ao incluir uma ação, registre um identificador estável, sua etapa e se é seguro destacá-la. Prefira `data-support-target` para textos dinâmicos ou repetidos. Seletor, rótulo ou identificador só são usados se constarem na lista revisada.

O guia não clica, envia, restaura, autentica nem troca de módulo. Só aponta para um controle inequívoco, renderizado e habilitado. Se houver várias linhas, a seleção local explícita pode resolver ações não destrutivas; caso contrário, pede ao operador que selecione ou filtre. Confirmações, operações marcadas como irreversíveis e alguns controles de segurança recebem apenas explicação, e diálogos modais continuam sem sobreposição. A consulta local não envia perguntas, valores de campos nem texto da página ao provedor. Para pendências, continua valendo o estado autorizado do painel; conferir o crédito no banco não pode ser substituído pela mascote.

Exemplos: «¿Qué botones hay aquí?», «¿Para qué sirve Registrar feriado?» e «¿Dónde queda?». Ao não reconhecer um botão, pergunte pelo fluxo ou siga a ajuda do módulo; a mascote não deve inventar uma localização.

O teste de inventário confere os elementos de ação de JSX, incluindo variações condicionais. Use um identificador de guia estável em cada botão que pode ser indicado e um identificador de explicação em ações de sessão antes do login, confirmações protegidas e controles internos da conversa. A mascote não adivinha entre rótulos curtos iguais; prefere o registro ativo apenas quando a ação permite isso. Se o controle está em outro módulo, responde com o nome da tela e oferece destacar sua entrada no menu, sem navegar sozinha.
