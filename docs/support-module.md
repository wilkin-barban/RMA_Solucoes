# Soporte e Mascota

**Auditoria R8:** use o [roteiro de testes de Soporte e da mascote](qa-r8-support-mascot.md) para validar o módulo sem alterar dados de produção.

O módulo está no painel autenticado da Central Noturna. O site público não foi alterado. O contato técnico mostra o e-mail público e aponta para a [página inicial do portfólio profissional de Wilkin](https://wilkinbarban.duckdns.org/), separado do contato comercial. O guia vem de `docs/central-noturna-guia-primeiros-passos.pdf`: a API responde com o arquivo, não com a página da SPA. Após a transferência, o painel mostra os primeiros 12 caracteres do SHA-256 como revisão do arquivo.

## Habilitação

1. Sem configuração adicional, o contato, o PDF, a mascote, a ajuda local e o aviso de notificações ficam disponíveis. Não há chamadas automáticas a DeepSeek.
2. O operador da infraestrutura define `SUPPORT_ADMIN_IDS` com IDs reais de usuários autorizados, separados por vírgula, e `SUPPORT_MASTER_KEY` com **32 bytes aleatórios codificados em Base64**, mantidos fora da base, do repositório e dos logs. Não reutilizar o JWT secret. A configuração fica invisível para os outros usuários.
3. Numa sessão nova do administrador, em **Soporte → Configurar DeepSeek**, confirmar a senha atual e apresentar a chave. O servidor valida o provedor e lista modelos, testa texto com uma pergunta fixa e visão com uma imagem sintética. Depois de salvar, **Ativar IA** é uma ação separada, com confirmação de senha. Nenhuma chave é lida de volta.
4. Para desativar, usar **Desativar IA**. Para revogar o segredo local, **Remover chave** e revogar a chave na conta DeepSeek quando aplicável. Uma troca de chave abortada não afeta a configuração anterior. Uma troca da chave mestra requer nova configuração antes de reativar o acesso. Não imprimir a configuração interpolada do Compose nem anexar arquivos de segredos a diagnósticos.

Se o acesso administrativo ainda não estiver provisionado ou se a sessão não tiver permissão, a seção **DeepSeek** informa que a configuração não está disponível. Habilitar o assistente para um administrador não ativa a IA nem instala uma credencial de provedor.

A prova de configuração expira em 5 minutos e pertence à sessão que forneceu a chave. Após expiração ou reinício do processo, é preciso testar novamente. A chave do provedor é cifrada com AES-256-GCM; o serviço não precisa abrir quaisquer registros operacionais para gerar respostas.

## Limites do piloto

- Perguntas guiadas por tela, em português do Brasil e com resposta gerada pelo modelo. A demonstração visual é uma captura **fictícia**; não há upload livre de arquivos, captura da tela do operador ou histórico persistente. Esses controles evitam enviar dados privados ao provedor.
- A mascote recebe um indicador de avisos pendentes do painel, sem encaminhá-lo à IA. Não atualiza nem descarta avisos, não consulta registros brutos e não tem ferramentas de escrita. Novas consultas precisam de escopo e contrato próprios.
- Pix fica fora da mascote. Ler um comprovante não comprova liquidação e não muda estado de fechamento.
- Para introduzir a funcionalidade em produção, confirmar responsável autorizado, revisar visualmente as capturas do PDF e executar prova real de texto e visão com dados fictícios e credencial dedicada. Não usar registros e comprovantes reais para testes. Não publicar ou ativar a IA como parte de um teste local.

## Validação

Usar o Node 22.23.4 do CI:

```sh
npm ci
npm run check
node --test packages/backend/test/support.test.mjs packages/web/test/support.test.mjs
```

No navegador, em base sintética, confirmar download, ajuda sem IA, configuração administrativa, texto, visão, Escape, posição, ocultação e acesso móvel. Simular o provedor para testes repetíveis; uma resposta simulada não valida as credenciais nem o comportamento de DeepSeek real.

## Consultas da operação e lembretes

- Em **Visão geral**, **Lançamentos** ou **Fechamento**, **O que falta neste mês?** mostra o próximo passo do cliente, contrato e mês selecionados. O botão **Abrir Fechamento** mantém esse contexto; não envia para conferência e não altera o estado.
- Em **Lançamentos**, abra **Peças** ou clique em **Editar** na visita para definir o contexto da segunda consulta. A mascote diferencia mês bloqueado, fechamento pago, falta de máquina vinculada e falta de peça para anexar a foto. Quando essas causas não explicam o impedimento, ela pede para conferir o erro do formulário.
- Os lembretes aparecem no painel como balões discretos, sem áudio, sem roubar foco e sem alterar notificações. A mesma combinação de contexto e estado é avisada uma vez por sessão, com pelo menos 45 segundos entre avisos. O contexto é reavaliado ao mudar de seleção e, enquanto a tela está visível, até uma vez por minuto. Não aparecem com a mascote oculta, em segundo plano ou sobre diálogos de confirmação.
- As duas consultas e os avisos funcionam sem DeepSeek. O endpoint autenticado devolve somente códigos operacionais e valida o vínculo entre cliente, contrato, mês e lançamento; não retorna nomes, valores, fotos ou outros registros crus.

## Radar, guia visual e diagnóstico

- **Radar de pendências:** em **Visão geral**, a mascote pode mostrar até três próximos passos. Para abrir depois, vá a **Soporte → Ferramentas da mascote → Radar de pendências**. A ordem é fechamento enviado a conferir, tarifa vigente que acaba em até sete dias (sem sucessora que cubra o dia seguinte), faturado a conferir e rascunho. O radar não avisa de vencimento contratual nem comprova crédito. Cada item abre o contrato/mês correspondente, sem alterar registros. Um aviso não se repete na mesma sessão; itens resolvidos saem na próxima consulta, ao trocar de módulo ou em até um minuto com a aba visível.
- **Mostre onde:** em **Soporte → Ferramentas da mascote**, selecione a **Tela de referência** e escolha **Localizar «…»**. Em **Fechamento**, aponta para **Abrir PDF A4** ou **Criar rascunho**; em **Lançamentos**, para **Novo atendimento**; em **Parâmetros**, para **Tarifas por vigência**. O destaque só aparece para o controle registrado, único, visível e disponível nesse contexto. Se não estiver disponível, ela explica sem apontar para outro controle. Escape encerra o destaque; nenhuma ação do formulário é executada.
- **Diagnóstico de PDF e fotos:** depois da falha, feche o aviso do aplicativo se houver e abra **Soporte → Ferramentas da mascote → Diagnóstico de PDF e fotos**. Sessão, conexão, serviço, formato/tamanho de foto e mês bloqueado têm orientações distintas; causas não confirmadas são marcadas como tais. O resumo traz apenas módulo, horário de Brasília e código. Revise antes de usar **Copiar resumo**; não há envio automático. O último diagnóstico dura até 15 minutos e não é exibido fora da sessão e do contexto em que ocorreu.
- As três ferramentas funcionam sem IA. `GET /api/support/radar` usa a autorização existente do painel e devolve somente códigos, identificadores internos para navegação, mês e fim de vigência quando aplicável. O cliente não envia identificadores ao consultar o radar; não há consultas genéricas.

## Como a mascote conversa e recebe um nome

- A saudação usa apenas o primeiro nome do perfil autenticado. Se o perfil não informar um nome utilizável, a mascote diz «Oi!» sem exibir e-mail ou identificador. Ela usa português do Brasil, com tom próximo e orientações sobre a tela atual. As respostas da IA têm a mesma instrução de idioma e tom.
- Ao abrir **Soporte → Opções da mascote** pela primeira vez, a mascote sem nome pode perguntar «Ainda não tenho nome. Quando quiser, você me dá um?». **Agora não** não bloqueia a ajuda. O convite não aparece sozinho, não compete com o radar nem rouba o foco e só pode voltar sete dias depois. **Escolher nome** continua ali para quando o operador quiser.
- **Trocar nome** altera apenas a preferência da mascote para aquele operador naquele navegador. O nome não é sincronizado entre dispositivos. Nem o nome do operador nem o da mascote vai para DeepSeek. Não há alteração em clientes, contratos ou demais registros.

## Conversar com a mascote

Clique na engrenagem para abrir só a conversa e escreva em **Sua pergunta**. A janela acompanha a mascote ao arrastar ou mover com as setas e muda de lado perto das bordas. Radar, **Mostre onde**, diagnóstico, consultas rápidas e **Opções da mascote** ficam em **Soporte**, assim como a configuração de DeepSeek. O clique direito na engrenagem leva a **Soporte**.

- Dúvidas iniciais em **Visão geral**, **Lançamentos** e **Fechamento**: resumo e radar, visitas, fotos de peças, PDF A4, rascunho, conferência, fatura externa e WhatsApp manual. O campo aceita texto livre; a interpretação inicial tem vocabulário limitado em português, espanhol e inglês. Fora desses assuntos, a mascote não adivinha: pede uma pergunta mais específica ou oferece a ajuda local do módulo.
- Exemplo em **Fechamento**: escreva «¿Cómo saco el PDF?». A resposta é em português. Em seguida, «Sí» ou «Onde fica?» pede à mascote que destaque **Abrir PDF A4**. O destaque usa o mesmo alvo registrado de **Mostre onde**; não clica e só aparece se o botão válido estiver presente. Quando perguntado o que falta no mês, o servidor consulta diretamente o estado autorizado da seleção, sem IA.
- Até seis interações ficam visíveis em memória no navegador. Fechar o painel, trocar tela, cliente, contrato, mês, visita ou sessão descarta o contexto anterior. O servidor guarda temporariamente apenas o assunto e o alvo permitido, isolados por sessão/contexto; o encadeamento expira após cinco minutos sem interação.
- O provedor recebe somente uma pergunta reconstruída de um catálogo fixo e orientações versionadas, nunca texto digitado, nomes, histórico bruto, IDs ou estados privados. Perguntas com dados sensíveis reconhecíveis são recusadas sem mostrá-los na conversa. Consultas de dados continuam locais e de leitura; a mascote não executa mudanças. Com a IA desligada, falha do provedor ou resposta fora das verificações, o painel usa orientação local; não envia arquivos nem Pix.
