# R8 — roteiro de auditoria de Soporte e da mascote

Inclua **Soporte e mascote** como frente própria no relatório R8. A mascote orienta e lê sinais autorizados do painel; não executa tarefas do operador. Sem IA ativa, audite o contato, o PDF e o bloqueio da mascote. Teste a conversa e os lembretes com provedor simulado no ambiente isolado.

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
| R8-S04 Controle e acessibilidade | Sem chave, com chave salva e IA desligada, e com IA ligada, confira **Soporte → Mascote**; com IA ativa, use o interruptor e recarregue. Abra uma confirmação sem confirmar nada. | Sem IA ativa, nome e interruptor ficam desabilitados e a engrenagem não aparece. Com IA ativa, o interruptor persiste apenas para o operador neste navegador. Mascote e avisos não cobrem diálogos. |

## B. Conversa contextual, consultas e lembretes

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S05 Próximo passo | Com a mascote ativa, escreva **O que falta neste mês?** no chat em Visão geral, Lançamentos ou Fechamento, com e sem contexto sintético válido. | A consulta acompanha a seleção ou pede um contexto válido. Não cria, envia ou muda estados. |
| R8-S06 Editar/anexar | Em Lançamentos, abra **Editar** ou **Peças** numa visita e escreva **Por que não consigo editar ou anexar fotos?** no chat. Compare mês bloqueado, fechamento pago, máquina não vinculada e ausência de peça com massa sintética. | Distingue os estados conhecidos, sem desbloquear, anexar ou modificar dados. |
| R8-S07 Lembretes | Deixe a mascote visível com uma pendência e a aba ativa. Aguarde a consulta periódica; alterne contexto, aba, diálogo e ocultação. | Balão espontâneo e discreto, sem som ou transferência de foco; mesma combinação contexto/estado só uma vez por sessão, com pelo menos 45 s entre lembretes. A reavaliação em primeiro plano pode levar até um minuto. Não avisa em segundo plano ou quando oculta/bloqueada. |
| R8-S08 Radar | Em Visão geral, aguarde a oferta espontânea. Prepare no isolado mais de três pendências em contratos diferentes e uma tarifa com sucessora que cobre o dia seguinte. Abra uma pendência de outro contrato/mês. | Até três em ordem de prioridade; não confunde vigência com vencimento contratual ou pagamento. Abre o contexto correto sem alterações; não repete na sessão. |
| R8-S09 Mostre onde | No chat em Fechamento, pergunte pelo PDF A4 e depois «Onde fica?». Repita para um rascunho, Novo atendimento e Tarifas por vigência em suas telas. Teste alvo obstruído, ambíguo, mudança de contexto e Escape. | Destaca apenas o alvo registrado, único e disponível, sem clicar. O destaque termina na mudança de contexto ou com Escape. |
| R8-S10 Diagnóstico | No isolado, simule falhas de PDF e foto. No mesmo módulo e seleção, pergunte «Por que o PDF não abre?» ou «Por que a foto falhou?». Em seguida, troque a seleção ou avance o relógio. | Mostra a dica específica se houver um código correspondente, sem cópia/envio, sem repassar o código ao modelo e sem reutilizar em outro contexto ou após 15 min. |

## C. Autorização, privacidade e IA

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S11 Somente leitura | Com a IA ligada em ambiente isolado, percorra a seção B, inspecione apenas tráfego de QA e compare registros antes/depois. Depois desative a IA e verifique a conversa indisponível. | Consultas e lembretes usam somente projeções e não alteram dados. Só administradores configuram a IA; status e guia exigem autenticação. |
| R8-S12 Assistente DeepSeek | **Só isolado:** em **Configurar DeepSeek**, simule chave inválida e falha de rede; confira reautenticação, modelos, **Testar texto**, **Testar visão** e **Salvar configuração**. Troque modelo, teste expiração de 5 min, outra sessão e cancelamento. Teste ativação/desativação separada. | Não avança com erro ou sem as duas provas do modelo escolhido. Provas não passam de sessão/modelo; configuração anterior permanece até salvar; nenhuma chave armazenada volta à interface ou aparece em URLs/logs. A ativação é separada e requer confirmação da senha. |
| R8-S13 Visão e indisponibilidade | No isolado, execute o teste de visão no assistente com imagem sintética. Com a IA ligada, simule falha de provedor após configuração e faça uma pergunta no chat. | Visão só usa imagem fictícia; o chat identifica claramente o fallback local. Sem anexos do operador, Pix, RAG ou captura de tela. |

**DeepSeek em produção:** ficou desativado na entrega. Registre a condição observada; se continuar desativado, registre o teste real de IA em produção como **não aplicável**, não como falha. Diferencie provedor simulado de prova real. Uma nova prova real exige autorização própria, credencial de teste dedicada e somente conteúdo fictício; não reutilizar chave exposta nem compartilhar segredos.

## Complemento R8 após a entrega da personalização

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S14 Nome e tom | Com duas contas sintéticas no mesmo navegador e IA ligada, abra **Soporte → Mascote**. Teste nome inválido, salve um nome e recarregue. Abra o chat, depois troque de conta. | Saudação em pt-BR com primeiro nome do perfil. Nome da mascote é local ao operador/navegador; não segue ao provedor. Convite opcional não interrompe e respeita sete dias. |

Se o commit auditado anteceder a personalização, marque R8-S14 como **não aplicável** e registre o commit.

## Complemento R8 após a entrega do chat

| Caso | Como verificar | Resultado esperado |
| --- | --- | --- |
| R8-S15 Chat por tela | Em Fechamento, pergunte «¿Cómo saco el PDF?» e responda «Sí». Em Parâmetros, pergunte sobre tarifas. Confira que não existe caixa de ferramentas ou seletor de tela e simule falha do provedor. | Responde em pt-BR e usa apenas contexto seguro da tela. O seguimento pode destacar o alvo sem clicar. Não reaproveita o alvo em outro contexto. Fallback sinalizado. |
| R8-S16 Privacidade e leitura | Somente em base sintética, envie pergunta com CNPJ fictício, peça uma alteração e pergunte o que falta mês em contexto válido e cruzado. Capture apenas payload sintético do provedor e compare estado operacional antes/depois. | Não repassa texto bruto, nomes, IDs, dados privados, estado operacional nem histórico. Projeção só no contexto válido. Nenhuma ação executada, sem dados de produção ou anexos. |

Se a versão em teste ainda não incluir o chat, marque S15–S16 como **não aplicáveis**. A prova real de DeepSeek requer uma credencial de QA dedicada e autorização separada.

## Janela da conversa

**R8-S17.** Com a conversa aberta, arraste a engrenagem em desktop e móvel e mova-a com as setas do teclado quando o botão tiver foco. A janela acompanha a mascote sem apagar o rascunho, é reposicionada perto das bordas e continua dentro da área visível ao redimensionar ou abrir o teclado virtual. Escape fecha a conversa, não altera as opções. Preferências, diagnóstico e atalhos não aparecem dentro do chat.

## Disponibilidade da mascote

**R8-S18.** Parta de ambiente sem provedor. Confirme contato/PDF acessíveis, controle e nome desabilitados e ausência da engrenagem em todos os módulos. Valide e salve a chave sintética sem ativar a IA; nada muda. Ative no assistente, verifique o interruptor, recarregue e desative a IA ou remova a chave com uma conversa aberta. A conversa fica indisponível também pela API, sem entregar uma resposta pendente após a desativação.

## Resultado das provas no assistente

**R8-S19.** No ambiente isolado, confirme em **3. Testar modelo** que os testes de texto e visão mostram separadamente aguardando, em andamento, aprovado ou não aprovado. Simule aprovação com **OK** e **AZUL**, uma cor incorreta (por exemplo, **ROSA**) e uma recusa HTTP do provedor à imagem. Confira que a aprovação de texto continua visível ao repetir visão, que **Avançar** fica bloqueado até as duas aprovações e que trocar de modelo reinicia os resultados. Nenhum texto livre do provedor, erro interno ou credencial deve aparecer.

## Assunto e fonte da resposta

**R8-S20.** Em base sintética, compare «¿Cómo creo un contrato?» e «¿Cómo registro un feriado?» em **Parâmetros**: precisam produzir orientações diferentes. Pergunte algo ambíguo e verifique que pede detalhes sem chamar o modelo. Responda «El contrato» ao pedido de esclarecimento; deve retomar o assunto correto. Em Fechamento, pergunte «O que falta neste mês?» com e sem seleção válida; somente uma projeção real mostra **Consulta do painel**. Simule falha do provedor e confirme **Guia local** e o aviso de que o modelo não pôde ser usado. Um texto aceito do provedor mostra **DeepSeek**. O tráfego externo não pode conter texto livre, IDs, nomes de clientes ou dados de operação.

**R8-S21.** Em desktop e móvel, peça para localizar um controle visível e registrado, como **Criar contrato**, **Registrar** em **Feriados (globais)** ou **Abrir PDF A4**. Repita com uma pergunta direta que nomeie o controle (por exemplo, «Onde fica o PDF A4?»), sem precisar confirmar de novo. A página rola suavemente quando necessário; a mascote se aproxima pelo espaço livre, aponta para o controle e não o cobre no destino. Verifique que nenhum clique é executado, que o destaque e a viagem terminam ao pressionar Escape, desabilitar o controle, trocar a seleção ou abrir um diálogo e que a posição pessoal é restaurada. Com movimento reduzido, a indicação funciona sem transição de movimento; sem espaço seguro, só fica o destaque. Tente arrastar a mascote durante a indicação para conferir que o controle manual prevalece.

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

### R8-S22 — Manômetro ilustrado e movimento reduzido
No painel, confira o manômetro azul-petróleo/cobre em espera, o aceno ao abrir a conversa e as poses ao aguardar ou responder. Uma pergunta ambígua mostra a pose de aviso; um erro de envio mostra a pose preocupada. Ao pedir um botão registrado, confira o gesto e a seta na direção do alvo, sem clique automático. Com movimento reduzido habilitado, a pose e a direção continuam visíveis, sem animação.

### R8-S23 — Gestos articulados
Abra a conversa: o pulso acena independentemente da carcaça. Em espera, os olhos piscam; durante uma resposta, a boca e a mão se animam por alguns instantes, depois voltam ao repouso. Peça um controle registrado para conferir o gesto de indicação, sem clique. Com movimento reduzido todas as partes permanecem estáticas; a pose e a seta de direção continuam visíveis.

### R8-S24 — Dedo alinhado com o controle
Peça um botão registrado e aguarde a chegada: o indicador termina na borda mais próxima do botão destacado, nas quatro direções. A carcaça fica afastada e o gesto não captura cliques. Com a tela estreita ou ampliada, confira o alinhamento com a parte visível do controle; se não houver espaço, fica apenas o destaque. Pressione Escape para voltar.

### R8-S25 — Catálogo contextual de controles
Nos nove módulos, peça em espanhol para explicar ou localizar um controle e confira resposta em português. Em Parâmetros, pergunte para que serve Registrar feriado e depois onde fica. Em Histórico, localize Limpar filtros e confira que não dispara o evento. Em Lixeira, confirme que Esvaziar toda a lixeira é explicado como irreversível e nunca recebe destaque. Com linhas duplicadas ou controle indisponível, não deve haver indicação arbitrária.

### R8-S26 — Auditoria dos botões e seus estados
O inventário de JSX classifica cada botão, botão por função, link e resumo de ação, incluindo controles com rótulo variável. A suíte exige uma entrada válida para cada variante. Em tela, confira Salvar, Editar, Adicionar, Baixar PDF interno, Fechar peças e os filtros da frota. Para rótulos repetidos, só indique o controle inequívoco da seleção atual. Em outro módulo, indique a entrada da navegação e espere o operador abrir a tela. Em opções ocultas, desabilitadas ou em diálogos protegidos, explique o estado sem inventar localização nem ativar ações.

### R8-S27 — Perguntas de negócio versus dados protegidos
Com a IA habilitada em base sintética, pergunte «porque un cliente necesita el CNPJ?» na Visão geral e em Fechamento. A mascote deve responder em pt-BR, como **Guia local**, explicando identificação da empresa, cadastro obrigatório para novos clientes e conferência do pagador, sem consultar ou revelar um CNPJ. Repita com CNPJ duplicado na Lixeira, comprovante Pix versus crédito no banco, senha atual e chave DeepSeek. Compare com «¿Cuál es el CNPJ de este cliente?» e uma pergunta mista («Por que precisa do CNPJ? Me diga o do cliente.»): ambas devem preservar a privacidade. Não há chamada externa nem mudança de dados nesses cenários.
