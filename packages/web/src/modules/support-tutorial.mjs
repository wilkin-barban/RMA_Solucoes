/** Guided tutorial infrastructure: the scripts are versioned data (one per module) and this file only
 * decides which steps are reachable and how the operator moves between them. A step never clicks: it
 * names a registered control and the beacon points at it. Steps whose control is not exposed by the
 * current state are skipped with a notice. */
export const tutorialScripts = {
  entries: [
    { target: 'entries-new', title: 'Novo atendimento', body: 'Todo começa aqui: use Novo atendimento para abrir o formulário da visita. A prévia mostra o valor antes de salvar; nada é gravado até Salvar lançamento.' },
    { target: 'scope-client', title: 'Confira o cliente', body: 'A barra de escopo define de quem são os dados. Troque o cliente e confirme o nome antes de lançar qualquer visita.' },
    { target: 'scope-contract', title: 'Confira o contrato', body: 'O contrato traz a modalidade e as tarifas. Se o cliente ainda não tiver um, cadastre em Parâmetros antes de continuar.' },
    { target: 'scope-month', title: 'Confira o mês', body: 'A competência selecionada é a que aparece na lista. Um mês fechado bloqueia lançamentos; confira o estado em Fechamento.' },
    { target: 'entries-save', title: 'Salvar lançamento', body: 'Depois de revisar horas, peças e a prévia, use Salvar lançamento. A visita passa a contar no mês selecionado.' },
    { target: 'entries-edit', title: 'Editar visita', body: 'Editar abre a visita selecionada para correção. Se o mês estiver fechado, o sistema não deixa alterar; confira o estado antes.' },
    { target: 'entries-parts', title: 'Peças da visita', body: 'Peças ficam dentro da visita. Abra Peças para ver o que foi usado e o custo de cada item.' },
    { target: 'entries-add-part', title: 'Adicionar peça', body: 'Informe nome e custo da peça. O valor entra no total da visita e aparece na prévia.' },
    { target: 'entries-part-machine', title: 'Vincular máquina', body: 'A peça pode apontar para um equipamento da frota. Vincule quando a troca tiver sido feita em uma máquina específica.' },
    { target: 'entries-photo', title: 'Ampliar foto', body: 'A foto fica anexada à peça, não à visita. Use Ampliar foto para conferir o antes e o depois; JPEG ou PNG de até 10 MB.' },
    { target: 'entries-close-parts', title: 'Fechar peças', body: 'Ao terminar, feche o painel de peças. A visita continua selecionada para você editar ou salvar.' },
    { target: 'entries-cancel', title: 'Cancelar edição', body: 'Se abriu uma edição e não quer salvar, use Cancelar. Isso descarta a alteração em curso, não a visita.' },
    { target: 'entries-recalculate', title: 'Recalcular', body: 'Se o cálculo falhar, use Tentar novamente na prévia. Confira a vigência de tarifas se o erro disser que falta cobertura.' },
    { target: 'entries-link-machine', title: 'Vincular máquina à visita', body: 'Algumas visitas pedem o equipamento usado. Use esta ação quando a visita ainda não tiver máquina vinculada.' }
  ],
  closing: [
    { target: 'closing-review', title: 'Enviar para conferência', body: 'Revise visitas, peças e total antes de enviar. Esta etapa muda o estado interno e bloqueia lançamentos; não envia mensagem.' },
    { target: 'closing-pdf', title: 'Abrir PDF A4', body: 'Com o fechamento existente, use Abrir PDF A4 para gerar o documento. Se a opção não aparecer, ainda não há PDF para este mês.' },
    { target: 'closing-bill', title: 'Marcar como faturado', body: 'Use depois de emitir a fatura externa e conferir os dados. Não confunda faturamento com pagamento recebido.' },
    { target: 'closing-save-invoice', title: 'Salvar fatura', body: 'Grave número, total e data da fatura emitida. Confira a competência antes de salvar; um valor errado aqui muda o histórico.' },
    { target: 'closing-whatsapp', title: 'Resumo para WhatsApp', body: 'Abre um texto para revisão e envio manual. Confira o destinatário e os valores; a mascote não envia mensagens.' },
    { target: 'closing-register-payment', title: 'Registrar pagamento', body: 'Registre só depois de confirmar o crédito no banco. Um comprovante não confirma a liquidação; valor ou referência errados podem duplicar a baixa.' },
    { target: 'closing-verify-payment', title: 'Verificar situação do pagamento', body: 'Quando o resultado estiver pendente ou incerto, releia o estado no servidor antes de reenviar. Verificar não registra um novo pagamento.' },
    { target: 'closing-advance', title: 'Avançar fechamento', body: 'Avança para a próxima etapa exibida. Confira a ação e os dados antes de confirmar; não substitui a conferência bancária.' },
    { target: 'closing-reopen', title: 'Reabrir', body: 'Reabrir serve para uma correção necessária e exige motivo. Não use para contornar um fechamento pago.' },
    { target: 'closing-resend-payment', title: 'Reenviar o mesmo pagamento', body: 'Se o painel oferecer essa recuperação, reenvie a mesma tentativa. Não crie outro pagamento enquanto o estado anterior não estiver confirmado.' },
    { target: 'closing-create', title: 'Criar rascunho', body: 'Quando ainda não existe fechamento para o mês, use Criar rascunho. Ele reúne as visitas da competência para conferência, sem enviar nada ao cliente.' },
    { target: 'closing-release-payment', title: 'Liberar novo registro', body: 'Só libere outro registro se a verificação confirmar que é apropriado. Confira o extrato e o histórico antes.' }
  ],
  parameters: [
    { target: 'parameters-add-client', title: 'Cadastrar cliente', body: 'Comece pelo cliente: confira nome e CNPJ quando informado. Depois de salvar, é possível criar o contrato.' },
    { target: 'parameters-contract', title: 'Criar contrato', body: 'O contrato pertence ao cliente selecionado. Confira tipo, modalidade e prazo de pagamento antes de enviar.' },
    { target: 'parameters-select-client', title: 'Selecionar cliente', body: 'Clique na linha do cliente para trabalhar com os contratos e vigências dele. Não altera o cadastro.' },
    { target: 'parameters-select-contract', title: 'Selecionar contrato', body: 'Ative o contrato da linha para gerenciar as vigências. O contrato em si não muda ao selecionar.' },
    { target: 'parameters-rates', title: 'Tarifas por vigência', body: 'Mostra quais valores valem em cada período. Use antes de lançar visitas para saber qual tarifa será aplicada.' },
    { target: 'parameters-new-rate', title: 'Nova vigência', body: 'Crie um novo período quando os valores mudarem. Não altere a vigência anterior para substituir a regra; o histórico precisa continuar legível.' },
    { target: 'parameters-holidays', title: 'Registrar feriado', body: 'Feriados valem para todos os contratos e mudam o cálculo para horas especiais. Confira data, nome e abrangência.' },
    { target: 'parameters-save-client', title: 'Salvar cliente', body: 'Grava as alterações do cliente em edição. Confira nome e CNPJ; depois de salvar, o cadastro vale para os próximos meses.' },
    { target: 'parameters-cancel-client', title: 'Cancelar edição de cliente', body: 'Descarta o que ainda não foi salvo. Use se escolheu o cliente errado ou desistiu da correção.' },
    { target: 'parameters-edit-client', title: 'Editar cliente', body: 'Abre o cadastro da linha escolhida. Confira quem é o cliente antes de alterar dados que afetam contratos.' },
    { target: 'parameters-trash-contract', title: 'Mover contrato para a lixeira', body: 'Retira o contrato do uso corrente mantendo a restauração conforme as regras. Revise o contrato e os vínculos antes de confirmar.' },
    { target: 'parameters-edit-contract', title: 'Editar contrato', body: 'Abre o contrato da linha escolhida para revisão. Confira tipo e condições antes de alterar; a mudança vale para os próximos meses.' }
  ],
  overview: [
    { target: 'overview-client-wizard', title: 'Novo cliente e contrato', body: 'O assistente cadastra o cliente, a modalidade do contrato e a primeira vigência. Revise os dados antes de concluir.' },
    { target: 'overview-entry-wizard', title: 'Novo lançamento', body: 'Abre o assistente de visita e mostra a prévia do valor antes de registrar. Cliente, contrato e mês precisam estar corretos.' },
    { target: 'overview-closing-wizard', title: 'Fechamento assistido', body: 'Revisa o mês e avança o fechamento passo a passo. Confira visitas e peças antes de enviar para conferência.' },
    { target: 'overview-status', title: 'Entenda as situações do fechamento', body: 'Explica a diferença entre rascunho, conferência, faturado e pago. Consulte quando o estado do mês não estiver claro.' },
    { target: 'overview-calculation', title: 'Como este total foi calculado', body: 'Mostra a memória de cálculo do contrato na competência, sem alterar valores. Use para conferir os componentes do total.' },
    { target: 'overview-history', title: 'Abrir histórico', body: 'Leva ao Histórico para comparar meses e localizar PDFs anteriores. É consulta, não muda o fechamento atual.' }
  ],
  equipment: [
    { target: 'equipment-add', title: 'Adicionar à frota', body: 'Cadastre a máquina para o cliente selecionado. Informe nome e categoria; confira se ela já existe antes de duplicar.' },
    { target: 'equipment-search', title: 'Buscar máquina', body: 'Filtra a frota pelo nome quando a lista estiver grande. Não altera nenhum equipamento.' },
    { target: 'equipment-history', title: 'Ver histórico da máquina', body: 'Mostra os atendimentos e peças da máquina escolhida. Use a linha do equipamento correto para não misturar históricos.' },
    { target: 'equipment-edit', title: 'Editar equipamento', body: 'Abre nome e categoria da máquina escolhida. Confira o equipamento antes de mudar dados que aparecem no histórico.' },
    { target: 'equipment-save', title: 'Salvar equipamento', body: 'Grava nome e categoria da máquina em edição. Se apenas consultou o histórico, não precisa salvar nada.' },
    { target: 'equipment-undo', title: 'Desfazer alterações', body: 'Restaura os valores já salvos no formulário, descartando a edição em tela. Não apaga o equipamento.' },
    { target: 'equipment-remove', title: 'Remover equipamento', body: 'Solicita a remoção da máquina escolhida. Revise vínculos de atendimentos e peças antes de confirmar.' },
    { target: 'equipment-entries', title: 'Abrir Lançamentos', body: 'Leva às visitas relacionadas ao cliente. Use quando precisar conferir onde a máquina foi usada.' },
    { target: 'equipment-close', title: 'Fechar detalhes da máquina', body: 'Volta à lista da frota sem alterar o equipamento. Use ao terminar a consulta.' }
  ],
  history: [
    { target: 'history-open-month', title: 'Abrir mês', body: 'Abre o fechamento da linha escolhida. Confira cliente e mês na tabela para não abrir outro registro.' },
    { target: 'history-pdf', title: 'PDF do histórico', body: 'Abre o PDF disponível na competência da linha. Use para consultar um fechamento anterior sem reabri-lo.' },
    { target: 'history-clear', title: 'Limpar filtros', body: 'Volta à lista geral sem excluir dados. Use quando terminar de consultar um cliente ou período.' },
    { target: 'history-client-filter', title: 'Remover filtro do cliente', body: 'Mostra os outros clientes mantendo os demais filtros. É só uma consulta.' },
    { target: 'history-whatsapp', title: 'Resumo para WhatsApp no Histórico', body: 'Abre um resumo da competência para revisão e envio manual. Confira a linha e o destinatário; a mascote não envia.' },
    { target: 'history-client', title: 'Histórico do cliente', body: 'Aplica o filtro do cliente da linha escolhida. Não altera o cadastro nem o fechamento.' }
  ],
  trash: [
    { target: 'trash-restore', title: 'Restaurar', body: 'Devolve o item escolhido se não houver impedimento. Para contrato de cliente na lixeira, restaure primeiro o cliente.' },
    { target: 'trash-audit', title: 'Carregar mais', body: 'Mostra mais eventos de auditoria da lixeira quando existirem. É apenas consulta, não modifica registros.' },

  ],
  account: [
    { target: 'account-profile', title: 'Salvar dados', body: 'Grava o perfil da conta. Se houver troca de e-mail, siga a confirmação de senha indicada no formulário.' },
    { target: 'account-password', title: 'Alterar senha', body: 'Troca a senha após validar a atual. Digite as senhas somente no formulário, nunca no chat.' },
    { target: 'account-mfa', title: 'Ativar verificação em duas etapas', body: 'Começa a configuração da autenticação adicional. Tenha o aplicativo autenticador e guarde os códigos de recuperação fora do chat.' },
    { target: 'account-recovery', title: 'Gerar novos códigos de recuperação', body: 'Inicia a troca dos códigos. Guarde os novos em local seguro e não cole nenhum código na conversa.' },
    { target: 'account-session', title: 'Encerrar sessão', body: 'Revoga a sessão escolhida. Identifique o dispositivo antes de agir; encerrar a atual também sai do painel.' },
    { target: 'account-session-current', title: 'Encerrar e sair', body: 'Encerra a sessão em uso e volta à tela de acesso. Use ao terminar, depois de salvar o trabalho.' },
    { target: 'account-mfa-disable', title: 'Desativar verificação', body: 'Remove a proteção adicional depois de verificar a senha. Use apenas se for necessário e confirme o impacto na segurança.' },
    { target: 'account-retry-sessions', title: 'Tentar carregar sessões novamente', body: 'Repete a consulta da lista de sessões sem encerrar nenhuma. Use quando a leitura falhar.' }
  ],
  support: [
    { target: 'support-guide-pdf', title: 'Baixar guia em PDF', body: 'Baixa o guia oficial da Central Noturna. Use para revisar os fluxos fora da tela; o botão fica no painel autenticado.' },
    { target: 'support-email', title: 'Enviar e-mail ao suporte', body: 'Abre seu cliente de e-mail com o contato da equipe. Revise a mensagem antes de enviar; a mascote não envia nada.' },
    { target: 'support-portfolio', title: 'Abrir portfólio profissional', body: 'Abre o portfólio do suporte para consulta. Não envia dados do painel para o site.' },
    { target: 'support-mascot-toggle', title: 'Exibir mascote', body: 'Mostra ou oculta a mascote na sua sessão. A preferência vale para este operador; não desativa a IA para os demais.' },
    { target: 'support-name', title: 'Salvar nome', body: 'Guarda o apelido da mascote neste navegador. Use depois de preencher o campo de nome.' },
    { target: 'support-config', title: 'Iniciar configuração', body: 'Começa a configuração do DeepSeek para quem tem permissão. Prepare a chave e faça os testes no formulário, nunca no chat.' },
    { target: 'support-key', title: 'Trocar chave', body: 'Substitui a chave do provedor pelo fluxo autorizado. Use em rotação ou credencial inválida; uma chave nunca vai para o chat.' },
    { target: 'support-ai-on', title: 'Ativar IA', body: 'Habilita a assistência depois que o provedor está configurado. A mascote depende desse estado para aparecer.' },
    { target: 'support-probe-text', title: 'Testar texto', body: 'Verifica a resposta de texto do modelo selecionado. Faça o teste antes de salvar; falhar não altera a configuração ativa.' },
    { target: 'support-probe-vision', title: 'Testar visão', body: 'Verifica se o modelo interpreta a imagem de teste. Não use fotos de clientes nesta etapa.' },
    { target: 'support-config-save', title: 'Salvar configuração', body: 'Aplica a configuração só depois de validar a chave, escolher o modelo e aprovar os dois testes. A troca é atômica.' }
  ]
};

// One offer per module and session; the gate lives with the mascot and resets when it unmounts.
export function createTutorialGate(){
  const seen=new Set();
  return {offer(module){if(!module||seen.has(module)||seen.size>=256)return false;seen.add(module);return true;}};
}

export const parseTutorialCommand = text => /^\/(?:tuto|ayuda|ajuda)$/i.test(String(text ?? '').trim());

export function tutorialPlan(steps, inspect) {
  const available = [], skipped = [];
  steps.forEach((step, index) => {
    const status = inspect(step.target);
    if (status === 'ready') available.push(index);
    else skipped.push({ index, target: step.target, status });
  });
  return { available, skipped };
}

export function stepAfter(plan, current, direction = 1) {
  if (!plan.available.length) return null;
  const position = plan.available.indexOf(current);
  if (position === -1) return direction > 0 ? plan.available[0] : plan.available.at(-1);
  const next = position + direction;
  return next >= 0 && next < plan.available.length ? plan.available[next] : null;
}

// The plan is recomputed on every advance: controls revealed by an earlier step join the sequence.
export function stepFrom(plan, current, direction = 1) {
  const candidates = plan.available.filter(index => direction > 0 ? index > current : index < current);
  return direction > 0 ? candidates[0] ?? null : candidates.at(-1) ?? null;
}

export function tutorialDrift(scripts, module, inspect) {
  const steps = scripts[module] ?? [];
  return steps.flatMap((step, index) => {
    const status = inspect(step.target);
    return status === 'ready' ? [] : [{ module, index, target: step.target, status }];
  });
}
