# Soporte e Mascota

O módulo está no painel autenticado da Central Noturna. O site público não foi alterado. O contato técnico mostra o e-mail público e aponta para o portfólio profissional de Wilkin, separado do contato comercial. O guia vem de `docs/central-noturna-guia-primeiros-passos.pdf`: a API responde com o arquivo, não com a página da SPA. Após a transferência, o painel mostra os primeiros 12 caracteres do SHA-256 como revisão do arquivo.

## Habilitação

1. Sem configuração adicional, o contato, o PDF, a mascote, a ajuda local e o aviso de notificações ficam disponíveis. Não há chamadas automáticas a DeepSeek.
2. O operador da infraestrutura define `SUPPORT_ADMIN_IDS` com IDs reais de usuários autorizados, separados por vírgula, e `SUPPORT_MASTER_KEY` com **32 bytes aleatórios codificados em Base64**, mantidos fora da base, do repositório e dos logs. Não reutilizar o JWT secret. A configuração fica invisível para os outros usuários.
3. Numa sessão nova do administrador, em **Soporte → Configurar DeepSeek**, confirmar a senha atual e apresentar a chave. O servidor valida o provedor e lista modelos, testa texto com uma pergunta fixa e visão com uma imagem sintética. Depois de salvar, **Ativar IA** é uma ação separada, com confirmação de senha. Nenhuma chave é lida de volta.
4. Para desativar, usar **Desativar IA**. Para revogar o segredo local, **Remover chave** e revogar a chave na conta DeepSeek quando aplicável. Uma troca de chave abortada não afeta a configuração anterior. Uma troca da chave mestra requer nova configuração antes de reativar o acesso. Não imprimir a configuração interpolada do Compose nem anexar arquivos de segredos a diagnósticos.

A prova de configuração expira em 5 minutos e pertence à sessão que forneceu a chave. Após expiração ou reinício do processo, é preciso testar novamente. A chave do provedor é cifrada com AES-256-GCM; o serviço não precisa abrir quaisquer registros operacionais para gerar respostas.

## Limites do piloto

- Perguntas guiadas por tela, em português do Brasil e com resposta gerada pelo modelo. A demonstração visual é uma captura **fictícia**; não há upload livre de arquivos, captura da tela do operador, chat com texto aberto ou armazenamento do histórico. Esses controles evitam enviar dados privados ao provedor.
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
