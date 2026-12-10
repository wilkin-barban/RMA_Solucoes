# R8 — roteiro de auditoria de Soporte e da mascote

Inclua **Soporte e mascote** como frente própria no relatório R8. A mascote orienta e lê sinais autorizados do painel; não executa tarefas do operador. A R8 deve testar as funções locais mesmo com a IA desligada.

**Referência da entrega:** [PR #8](https://github.com/wilkin-barban/RMA_Solucoes/pull/8), versão de produção `e932536` na entrega de 10/12/2026, com [CI de main aprovado](https://github.com/wilkin-barban/RMA_Solucoes/actions/runs/48604790557). Registre a versão efetivamente auditada se for outra. A entrega confirmou saúde da web/API, rotas protegidas e integridade do PDF; não confunda esses controles com a revalidação autenticada da R8.

## Antes de começar

- **Produção:** verificação de leitura, com conta de QA autorizada e dados sintéticos já disponíveis. Não cadastrar, alterar nem excluir registros para viabilizar um cenário. Não tocar clientes reais, cálculos, totais, fechamentos pagos, faturas, pagamentos, Lixeira ou sessões de terceiros. Não ativar/configurar DeepSeek em produção. Se faltar massa, execute o cenário em ambiente isolado e identifique isso no relatório.
- **Isolado:** use base descartável, duas contas (uma autorizada para administrar a IA, outra não), dois clientes/contratos sintéticos e meses em estados diferentes. Para falhas use provedor simulado, rede simulada e anexos fictícios. Não use dados, capturas ou chaves reais em evidências.
- **Navegador:** desktop e móvel (indique se emulado), mouse/toque e teclado. Faça uma passada com movimento reduzido e outra sem. Não use sessão pessoal de terceiros para obter cobertura.

## A. Entrada, guia e comportamento da mascote

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S01 Entrada e contato | Entre no painel e abra **Soporte**. Confira os links de **Suporte técnico** sem enviar mensagem. Compare com o site público e com uma sessão encerrada. | Contatos profissionais do desenvolvedor, separados dos comerciais. Mascote e módulo restritos ao painel autenticado. |
| R8-S02 PDF | Clique em **Baixar guia em PDF**. Abra o arquivo e confira o tipo, o conteúdo e a revisão mostrada. Compare o SHA-256 com [o PDF versionado](central-noturna-guia-primeiros-passos.pdf) da versão implantada. Repita a verificação de acesso sem sessão. | PDF real e legível; revisão com 12 caracteres iniciais do SHA-256, não HTML da SPA. A rota não entrega o arquivo a visitantes. |
| R8-S03 Presença e movimento | Navegue por Visão geral, Parâmetros, Lançamentos, Fechamento e Lixeira. Observe a engrenagem em repouso e ao abrir a ajuda, receber aviso ou apontar uma opção. Arraste com mouse e toque; redimensione, recarregue e confira a posição. | Gestos visíveis com movimento normal; posição pessoal e contida na janela. Não fica atrás de elementos comuns nem bloqueia formulários. Com movimento reduzido, a ajuda continua utilizável sem exigir a animação. |
| R8-S04 Controle e acessibilidade | Abra **Soporte → Opções da mascote** pelo menu ou com clique direito na engrenagem. Teste **Ocultar nesta sessão**, **Desativar para mim** e retorno por **Soporte**. Use Escape na ajuda; abra um diálogo de confirmação sem confirmar nada. | Ocultar é temporário; desativar persiste só para o operador. Mostrar/reativar funciona; Escape fecha a ajuda/destaque e o foco não se perde. Mascote e avisos não se sobrepõem ao diálogo nem reaparecem com sessão encerrada. |

## B. Consultas, lembretes e as três ferramentas

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S05 Próximo passo | Em Visão geral, Lançamentos ou Fechamento, escolha contexto sintético e clique **O que falta neste mês?**. Troque cliente, contrato e mês. Quando oferecido, use **Abrir Fechamento**. | A orientação acompanha a seleção atual. Abrir mantém o contexto correto, sem criar, enviar ou mudar estado. Sem seleção válida, a mascote pede contexto em vez de adivinhar. |
| R8-S06 Editar/anexar | Em Lançamentos, selecione uma visita por **Editar** ou **Peças** e use **Por que não consigo editar ou anexar fotos?** sem salvar nada. Compare mês bloqueado, fechamento pago, máquina não vinculada e ausência de peça, com massa sintética. | A orientação distingue as causas; sem visita ou sem causa conhecida, orienta a selecionar a visita ou conferir o formulário. Não desbloqueia, não anexa e não modifica dados. |
| R8-S07 Lembretes | Deixe a mascote visível com uma pendência e a aba ativa. Aguarde a consulta periódica; alterne contexto, aba, diálogo e ocultação. | Balão espontâneo e discreto, sem som ou transferência de foco; mesma combinação contexto/estado só uma vez por sessão, com pelo menos 45 s entre lembretes. A reavaliação em primeiro plano pode levar até um minuto. Não avisa em segundo plano ou quando oculta/bloqueada. |
| R8-S08 Radar | Em Visão geral, observe a oferta espontânea e abra **Soporte → Ferramentas da mascote → Radar de pendências** manualmente. Prepare no isolado mais de três pendências em contratos diferentes e uma tarifa com sucessora que cobre o dia seguinte. Abra uma pendência de outro contrato/mês. | Até três, em ordem: enviado a conferir, tarifa vigente a encerrar em até sete dias sem sucessora, faturado a conferir, rascunho. Não confunde fim de tarifa com vencimento de contrato ou pagamento. A navegação abre o contrato/mês correto; o radar espontâneo não repete o item na mesma sessão. |
| R8-S09 Mostre onde | Em **Soporte → Ferramentas da mascote**, selecione a tela de referência e use **Mostre onde → Localizar «…»** para Fechamento (**Abrir PDF A4**, **Criar rascunho**), Lançamentos (**Novo atendimento**) e Parâmetros (**Tarifas por vigência**). Em isolado, confira também alvo indisponível, obstruído ou ambíguo; troque de contexto ou pressione Escape. | Só destaca o controle registrado, único, visível e disponível. Não escolhe pelo texto aproximado, não substitui botões, não clica nem salva. A marca desaparece ao sair do contexto ou pressionar Escape. |
| R8-S10 Diagnóstico | No isolado, simule indisponibilidade ao abrir PDF e use foto fictícia de formato inválido. Abra **Diagnóstico de PDF e fotos** em **Soporte** sem alterar o contexto da falha; revise o resumo e troque seleção. Verifique expiração com relógio controlado. | Orientação correspondente, sem fingir certeza. Resumo apenas com módulo, horário de Brasília e código; cópia manual e nenhum envio. Não reaproveita fora da sessão/contexto ou após 15 min. |

## C. Autorização, privacidade e IA

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S11 Somente leitura | Com a IA desligada, percorra os casos B e compare o estado dos registros sintéticos antes/depois. Confira o tráfego local, a sessão encerrada e a conta que não administra IA. | Consultas e ferramentas não chamam DeepSeek nem alteram dados, notificações, cobranças ou fechamentos. Status, guia e radar exigem sessão; API também exige autorização administrativa para configurar IA. Projeções não devolvem registros brutos. |
| R8-S12 Assistente DeepSeek | **Só isolado:** em **Configurar DeepSeek**, simule chave inválida e falha de rede; confira reautenticação, modelos, **Testar texto**, **Testar visão** e **Salvar configuração**. Troque modelo, teste expiração de 5 min, outra sessão e cancelamento. Teste ativação/desativação separada. | Não avança com erro ou sem as duas provas do modelo escolhido. Provas não passam de sessão/modelo; configuração anterior permanece até salvar; nenhuma chave armazenada volta à interface ou aparece em URLs/logs. A ativação é separada e requer confirmação da senha. |
| R8-S13 Ajuda multimodal | **Só isolado:** após configurar, use **Como começo?**, **O que devo conferir?** e **Ler imagem de demonstração**; simule falha do provedor. Verifique que não existe envio de imagem do operador, Pix ou dados reais. | Perguntas guiadas em pt-BR e apenas imagem fictícia. Com falha, explica e mantém a ajuda local sem fingir resposta do modelo. Este caso cobre os botões guiados. Sem upload, RAG, treinamento, captura de tela real ou Pix nesta entrega. |

**DeepSeek em produção:** ficou desativado na entrega. Registre a condição observada; se continuar desativado, registre o teste real de IA em produção como **não aplicável**, não como falha. Diferencie provedor simulado de prova real. Uma nova prova real exige autorização própria, credencial de teste dedicada e somente conteúdo fictício; não reutilizar chave exposta nem compartilhar segredos.

## Complemento R8 após a entrega da personalização

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S14 Nome e tom | Com duas contas sintéticas no mesmo navegador, abra **Soporte → Opções da mascote** com a IA desligada. Feche o convite, reabra e recarregue. Escolha um nome, recarregue e entre na segunda conta. Em isolado, avance o relógio para verificar os sete dias; teste nome inválido e confira o corpo das solicitações de ajuda. | Saudação amigável em pt-BR com o primeiro nome da conta (nunca e-mail). Convite opcional apenas ao abrir as opções em Soporte, sem repetição antes de sete dias ou depois de nomear. Nome persiste somente no navegador e no perfil corretos. Nenhum dos nomes é enviado ao provedor. |

Se o commit auditado anteceder a personalização, marque R8-S14 como **não aplicável** e registre o commit.

## Complemento R8 após a entrega do chat

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S15 Chat e ferramentas | Abra a engrenagem, sem abrir a ajuda geral. Confira que a janela tem só **Sua pergunta** e a conversa. Procure radar, **Mostre onde**, diagnóstico e **Opções da mascote** em **Soporte**. Em ambiente isolado, pergunte «¿Cómo saco el PDF?» em Fechamento e responda «Sí». Troque a seleção, faça uma pergunta fora do assunto e simule falha do provedor. | Resposta em pt-BR; o seguimento destaca o PDF sem clicar. Não reaproveita o alvo em outro contexto. A falha informa o uso da orientação local. IA desligada não remove as ferramentas. |
| R8-S16 Privacidade e leitura | Somente em base sintética, envie pergunta com CNPJ fictício, peça uma alteração e pergunte o que falta mês em contexto válido e cruzado. Capture apenas payload sintético do provedor e compare estado operacional antes/depois. | Não repassa texto bruto, nomes, IDs, dados privados, estado operacional nem histórico. Projeção só no contexto válido. Nenhuma ação executada, sem dados de produção ou anexos. |

Se a versão em teste ainda não incluir o chat, marque S15–S16 como **não aplicáveis**. A prova real de DeepSeek requer uma credencial de QA dedicada e autorização separada.

## Janela da conversa

**R8-S17.** Com a conversa aberta, arraste a engrenagem em desktop e móvel e mova-a com as setas do teclado quando o botão tiver foco. A janela acompanha a mascote sem apagar o rascunho, é reposicionada perto das bordas e continua dentro da área visível ao redimensionar ou abrir o teclado virtual. Escape fecha a conversa, não altera as opções. Preferências, diagnóstico e atalhos não aparecem dentro do chat.

## Fechamento do relatório

- Para cada ID, anote **aprovado / falhou / bloqueado / não aplicável**, ambiente, commit, navegador, passos, esperado versus observado e evidência anonimizada. Diferencie leitura em produção, execução isolada, inspeção de código e simulação. Registre a causa do bloqueio e o que falta para completar; falta de cobertura não conta como aprovação.
- Repita regressões da R7: PDF A4 por hora sem segunda página em branco (e amostras de fixo/abono), sessões vencidas sem **Encerrar**, sessão atual com **Encerrar e sair**, alinhamento de taxas/horários/**Almoço**/**Janta** e Escape do visor de fotos. Exercite diálogos somente com massa sintética; não reabra fechamentos pagos nem encerre sessões reais.
- Não inclua tokens, cookies, chaves, dados comerciais, fotos ou comprovantes em capturas. Não faça correções ou alterações no ambiente de produção durante a coleta.

### Testes automatizados de referência

Em checkout isolado, com Node 22.23.4 conforme o CI:

```sh
npm ci
npm run check
# Recorte de Soporte para investigação; não substitui a suíte completa:
node --test packages/backend/test/support*.test.mjs packages/web/test/support*.test.mjs
```

Veja também [operação do módulo](support-module.md) e [especificação e histórico ODD](../odd/tasks/support-mascot.md).
