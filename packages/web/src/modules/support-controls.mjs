// First-party support knowledge only. Labels identify controls, never customer data.
export const panelLabels=Object.freeze({overview:'Visão geral',entries:'Lançamentos',equipment:'Equipamentos',
 parameters:'Parâmetros',closing:'Fechamento',history:'Histórico',trash:'Lixeira',account:'Minha conta',support:'Suporte'});
const items=[];
function add(module,id,label,tip,aliases='',options={}){
 items.push(Object.freeze({module,id,label,tip,aliases:aliases.split('|').filter(Boolean),...options}));
}
const within=(label)=>({labels:[label]});
const local=(module,rows)=>rows.forEach(([id,label,tip,aliases='',opts])=>
 add(module,id,label,tip,aliases,opts??within(label)));
const note={explainOnly:true};
const repeated=(labels=[])=>({labels, requiresRecord:true});
const destructive={explainOnly:true, sensitive:true};
for(const [module,label] of Object.entries(panelLabels)){
 add('*','nav-'+module,label,'Abre o módulo '+label+'. Use para trocar de tela.', 'abrir '+label+'|ir para '+label+'|ir a '+label+'|ir al módulo '+label+(module==='support'?'|abrir suporte|ir para o suporte|abrir soporte|ir para soporte|abrir el soporte|ir al soporte':''),{global:true});
}
local('*',[
 ['global-notifications','Notificações','Abre avisos do painel. Revise cada aviso e abra o contrato ou fechamento relacionado quando precisar.','campana de notificaciones|notificaciones',{global:true}],
 ['global-logout','Sair','Encerra a sessão atual. Use ao terminar o trabalho, depois de conferir que não há alterações pendentes.','cerrar sesión|salir de la cuenta|sair da conta|sair do painel',{global:true}],
 ['scope-client','Seletor de cliente','Troca o cliente em foco. Confirme o cliente antes de consultar ou registrar algo.','selecionar cliente|seleccionar cliente|selector de cliente|trocar o cliente|trocar de cliente|troco o cliente|mudar o cliente',{ids:['scope-client']}],
 ['scope-contract','Seletor de contrato','Troca o contrato do cliente em foco, sem editar o cadastro. Se não houver contrato, cadastre um em Parâmetros.','selecionar contrato|seleccionar contrato|selector de contrato|trocar o contrato|trocar de contrato|mudar o contrato',{ids:['scope-contract']}],
 ['scope-month','Seletor de mês','Mostra os dados da competência selecionada. Confira o mês antes de lançar visitas, peças ou consultar um fechamento.','selecionar mes|seleccionar mes|selector de mes|cambiar el mes|mudar o mes|trocar o mes|mudo o mes|trocar de mes',{ids:['scope-month']}],
 ['global-help','Ajuda do módulo','Mostra o guia da tela atual. Use quando precisar rever um procedimento ou o significado de um campo.','ajuda da tela|ayuda del modulo',{labels:['Ajuda'], titles:['Ajuda']}],
 ['global-retry','Tentar novamente','Repete a leitura que falhou. Use após conferir a conexão; se o aviso for sobre pagamento, leia a instrução de verificação antes de repetir qualquer registro.','reintentar|tentar de novo',{labels:['Tentar novamente','Tentar atualizar clientes e contratos novamente']}],
 ['global-notification-closing','Abrir fechamento da notificação','Abre o fechamento relacionado ao aviso escolhido. Use quando quiser ver o contexto daquele aviso.','abrir cierre de la notificación',{global:true,requiresRecord:true}],
 ['global-notification-contract','Abrir contrato da notificação','Abre o contrato relacionado ao aviso escolhido. Revise o aviso antes de navegar.','abrir contrato de la notificación',{global:true,requiresRecord:true}],
 ['global-dismiss-notification','Dispensar notificação','Retira o aviso da lista. Dispense depois de lê-lo; isso não resolve a pendência que o originou.','descartar notificación|dispensar aviso|dispensar',{global:true,requiresRecord:true}],
 ['global-extend-session','Continuar por mais 8 horas','Abre a confirmação da sua sessão. Use antes de expirar quando ainda precisar trabalhar.','prolongar sesión|extender sesión',{labels:['Continuar por mais 8 horas','Entrar novamente']}],
 ['global-confirm','Confirmar','Confirma a ação descrita no diálogo. Confira o objeto, a consequência e os dados antes de confirmar; em dúvida, cancele.','confirmación final|botón confirmar',note],
 ['global-wizard-next','Próximo','Avança o assistente depois de validar os dados da etapa. Se não avançar, revise os campos e os avisos.','siguiente paso del asistente|avançar assistente',note],
 ['global-wizard-back','Voltar','Retorna à etapa anterior para revisar os dados sem concluir o fluxo.','volver en el asistente|etapa anterior',note],
 ['global-wizard-finish','Concluir','Conclui o assistente, podendo gravar o cadastro preparado. Revise o resumo antes de confirmar.','finalizar asistente|concluir assistente',note],
 ['global-cancel','Cancelar','Fecha a etapa ou cancela a edição em curso conforme o diálogo. Verifique se há dados ainda não salvos.','cancelar diálogo|cancelar asistente',note]
]);
local('overview',[
 ['overview-client-wizard','Novo cliente e contrato','Abre o assistente para cadastrar um cliente, seu contrato e a vigência inicial. Use para iniciar um novo atendimento comercial.','nuevo cliente y contrato|cadastro assistido de cliente',{labels:['Novo cliente e contrato Cadastre cliente, contrato e vigência inicial.']}],
 ['overview-entry-wizard','Novo lançamento','Abre o assistente de visita e apresenta a prévia para conferência antes do registro.','nuevo registro|nueva visita|lancamento assistido',{labels:['Novo lançamento Registre um atendimento e confira a prévia.']}],
 ['overview-closing-wizard','Fechamento assistido','Abre a revisão guiada da competência. Use quando o mês estiver pronto para conferência.','cierre asistido|asistente de cierre',{labels:['Fechamento assistido Revise o mês e avance o fechamento.']}],
 ['overview-history','Abrir histórico','Abre o Histórico para consultar competências anteriores. Use para comparar um mês ou localizar um PDF anterior.','abrir historial|ver historial|fechamentos antigos|ver fechamentos antigos'],
 ['overview-evolution-month','Detalhe do mês na evolução do cliente','Mostra a composição do mês escolhido no gráfico Evolução do cliente: quanto cada contrato somou naquele mês e a situação de cada fechamento. Toque em outro mês para trocar o detalhe e no mesmo mês para fechar.','detalle del mes en la evolución|detalhe do mês na evolução|composição do mês na evolução',repeated()],
 ['overview-evolution-visits','Visitas do mês na evolução do cliente','Mostra as visitas daquele contrato no mês aberto no detalhe da Evolução do cliente: data, horário, valor e peças de cada visita, do mesmo jeito que Lançamentos e Fechamento apresentam. Toque de novo para ocultar a lista.','visitas del mes en la evolución|visitas do mês na evolução|ver as visitas do mês|lista de visitas do mês',repeated(['Ver as visitas do mês','Ocultar visitas do mês'])],
 ['overview-calculation','Como este total foi calculado','Mostra a memória de cálculo do contrato e da competência. Use para conferir os componentes sem modificar valores.','memoria de cálculo|desglose del cálculo|como se calcula este total|Como o valor é calculado|como o total foi calculado|como foi calculado o total'],
 ['overview-parts','Lançamentos › Peças','Leva ao módulo onde as peças são vinculadas aos atendimentos. Use para conferir a origem do custo apresentado.','detalle del costo de piezas']
]);
local('entries',[
 ['entries-new','Novo atendimento','Localiza o formulário de lançamento. Selecione cliente, contrato e mês antes de registrar a visita.','formulario de visita|nuevo atendimiento'],
 ['entries-save','Registrar lançamento','Grava a visita ou a edição preparada. Confira data, horário, pausas e máquinas; um mês fechado pode bloquear o envio.','guardar visita|guardar lanzamiento|registrar visita|registrar atendimento|salvar lançamento|salvar alterações da visita|salvar a visita|salvar visita',{labels:['Registrar lançamento','Salvar lançamento','Registrar atendimento','Adicionar lançamento']}],
 ['entries-cancel','Cancelar edição','Sai da edição da visita sem salvar as alterações ainda em tela. Use se abriu a visita errada.','cancelar edición de visita'],
 ['entries-parts','Peças do lançamento','Expande as peças e fotos daquela visita. Use a linha da visita correta antes de adicionar ou editar peças.','piezas de la visita|ver peças|abrir peças|peças',repeated(['Peças','Fechar peças'])],
 ['entries-attachments','Anexos da visita','Expande as imagens de evidência guardadas naquela visita, em modo somente leitura. Use para conferir ou baixar o anexo; a gestão fica no aplicativo Android.','anexos da visita|ver anexos|abrir anexos|anexos',repeated(['Anexos','Fechar anexos'])],
 ['entries-edit','Editar lançamento','Abre a visita escolhida para corrigir os dados. Confira a linha e se a competência está liberada.','editar visita|corregir visita',repeated(['Editar'])],
 ['entries-remove','Excluir lançamento','Solicita a exclusão da visita escolhida. Confira o registro e o fechamento antes de qualquer ação.','eliminar visita|excluir visita',{titles:['Excluir lançamento'],requiresRecord:true,sensitive:true}],
 ['entries-recalculate','Recalcular valor','Tenta reler o valor da visita quando o cálculo não carregou; não substitui a conferência das tarifas.','recalcular importe de visita',{labels:['Erro · recalcular'],requiresRecord:true}],
 ['entries-link-machine','Editar lançamento e associar máquina','Abre o lançamento para vincular uma máquina do cliente. Use antes de adicionar peça quando nenhuma máquina está vinculada.','asociar máquina a visita|vincular máquina ao atendimento'],
 ['entries-add-part','Adicionar peça','Grava uma nova peça na visita selecionada. Informe nome, custo e máquina; a competência precisa permitir alterações.','agregar pieza|añadir pieza|cadastrar peça|adicionar peça|adicionar uma peça'],
 ['entries-save-part','Salvar peça','Grava as alterações da peça em edição. Revise custo e máquina antes de salvar.','guardar cambios de pieza'],
 ['entries-edit-part','Editar peça','Carrega uma peça específica para edição. Escolha a peça na visita correta.','editar pieza',repeated(['Editar peça'])],
 ['entries-remove-part','Excluir peça','Solicita a exclusão da peça escolhida. Confira a peça e o impacto no fechamento; não confirme em dúvida.','eliminar pieza',{labels:['Excluir peça'],requiresRecord:true,sensitive:true}],
 ['entries-part-machine','Máquina da peça','Vincula a peça a uma das máquinas disponíveis para a visita. Use antes de salvar a peça.','selector de máquina de la pieza|máquina da peça',{selectors:['select.parts-machine-select']}],
 ['entries-photo','Ampliar foto','Abre a foto da visita ou peça em tamanho maior. Use quando precisar conferir um detalhe, sem alterar o registro.','ampliar foto|zoom da foto',{...repeated(),screens:['equipment']}],
 ['entries-upload-photo','Anexar foto','Envia uma imagem para a visita selecionada, se ela permitir edição. Confira a visita e a categoria da foto antes de enviar.','adjuntar foto|enviar foto',note],
 ['entries-remove-photo','Excluir foto','Remove a foto escolhida da visita após sua ação. Confira a imagem e o registro corretos antes de excluir.','eliminar foto|borrar foto|excluir antes|excluir depois',destructive]
]);
local('equipment',[
 ['equipment-search','Buscar máquina','Filtra os equipamentos do cliente pelo nome. Use quando a lista estiver grande.','buscar máquina|buscar equipo',{selectors:['input.equipment-search','label.equipment-search input']}],
 ['equipment-filters','Filtros da frota','Altera quais máquinas aparecem ou restringe o histórico pelo contrato; não modifica cadastros.','filtrar flota|filtrar equipamentos|ordenar equipamentos',note],
 ['equipment-add','Adicionar à frota','Cadastra uma máquina para o cliente selecionado. Confira se ela já existe e escolha a categoria.','agregar equipo|añadir equipo|cadastrar máquina|adicionar máquina|adiciono máquina|adicionar equipamento'],
 ['equipment-history','Ver histórico da máquina','Mostra os atendimentos e peças da máquina escolhida. Use a linha do equipamento correto.','historial de la máquina|histórico do equipamento|histórico da máquina|histórico de uma máquina',{titles:['Ver histórico'],requiresRecord:true}],
 ['equipment-edit','Editar equipamento','Abre os detalhes da máquina escolhida para editar nome e categoria. Confira o equipamento antes de mudar.','editar máquina|editar equipo',{titles:['Editar'],requiresRecord:true}],
 ['equipment-save','Salvar equipamento','Grava nome e categoria da máquina em edição. Se apenas consultou o histórico, não precisa salvar.','guardar equipo'],
 ['equipment-undo','Desfazer alterações','Restaura os valores já salvos no formulário de equipamento, descartando a edição em tela.','deshacer cambios de equipo'],
 ['equipment-remove','Remover equipamento','Solicita a remoção da máquina escolhida. Revise os vínculos de atendimentos e peças antes de confirmar.','eliminar máquina|borrar equipo',{titles:['Eliminar'],requiresRecord:true,sensitive:true}],
 ['equipment-close','Fechar detalhes da máquina','Fecha o detalhe do equipamento e volta à lista da frota.','cerrar detalles de la máquina',{labels:['Fechar']}],
 ['equipment-entries','Abrir Lançamentos','Vai à tela de visitas para consultar os lançamentos relacionados ao cliente.','abrir lanzamientos desde equipos']
]);
local('parameters',[
 ['parameters-contract','Criar contrato','Cria um contrato para o cliente selecionado. Confira cliente, tipo e prazo de pagamento antes de enviar.','crear contrato|cadastrar contrato|nouveau contrat'],
 ['parameters-holidays','Registrar feriado','É o botão Registrar em Feriados (globais). Confira data, nome e abrangência; uma data já cadastrada pode ser atualizada.','registrar feriado|cadastrar feriado|agregar feriado|registrar|cadastro de feriado|cadastrar um feriado|cadastro um feriado'],
 ['parameters-holidays-description','Descrição dos feriados','Mostra a explicação sobre feriados globais, horas especiais e a preservação da data. Consulte se não souber como os feriados afetam os atendimentos.','descrição dos feriados|explicação dos feriados'],
 ['parameters-rates','Tarifas por vigência','Mostra as tarifas do contrato e seus períodos de validade. Use para entender qual tarifa vale em cada data.','tarifas por vigencia|tarifas vigentes'],
 ['parameters-rates-description','Descrição das tarifas','Mostra a explicação sobre as vigências do contrato. Consulte se não souber quando uma tarifa vale ou como funciona o abono.','descrição das tarifas|explicação das vigências'],
 ['parameters-add-client','Cadastrar cliente','Abre a janela de criação de cliente. Confira nome e CNPJ na janela; depois é possível criar o contrato.','crear cliente|agregar cliente|cadastrar cliente|adicionar|cadastro de cliente|cadastro de cliente novo|cadastrar cliente novo|cadastro um cliente novo|cliente novo',{labels:['Criar cliente']}],
 ['parameters-save-new-client','Salvar novo cliente','Cadastra o cliente informado na janela de criação. Confira nome e CNPJ antes de salvar.','salvar cliente nuevo|salvar cadastro de cliente',{labels:['Salvar cliente']}],
 ['parameters-edit-client','Editar cliente','Abre a edição do cliente na linha escolhida. Confira quem é o cliente antes de alterar seus dados.','editar cliente',repeated()],
 ['parameters-save-client','Salvar cliente','Grava as alterações no cadastro do cliente em edição. Confira nome e CNPJ antes de salvar.','guardar cliente',{labels:['Salvar']}],
 ['parameters-delete-client','Excluir cliente','Solicita mover o cliente e seus vínculos afetados para a lixeira. Leia o aviso e confira os contratos antes de confirmar.','eliminar cliente|borrar cliente',destructive],
 ['parameters-edit-contract','Editar contrato','Abre o contrato da linha escolhida para revisão. Confira o tipo e as condições do contrato antes de editar.','editar contrato',repeated(['Editar contrato'])],
 ['parameters-trash-contract','Mover contrato para a lixeira','Retira o contrato do uso corrente, mantendo a possibilidade de restauração conforme as regras. Revise o contrato antes de confirmar.','mover contrato a la papelera',{labels:['Mover para a lixeira'],requiresRecord:true,sensitive:true}],
 ['parameters-new-rate','Nova vigência','Cria um período de tarifas para o contrato. Use quando os valores mudarem a partir de uma data; confira a data inicial e eventuais conflitos.','nueva vigencia|cadastrar nova vigência|nueva tarifa|mudar a tarifa|mudo a tarifa|trocar a tarifa'],
 ['parameters-edit-rate','Editar vigência','Abre as condições da vigência escolhida. Confira o período correto antes de corrigir tarifas ou horários.','editar vigencia',repeated()],
 ['parameters-save-rate','Salvar vigência','Grava a vigência em edição. Confira o intervalo e os valores antes de salvar.','guardar vigencia'],
 ['parameters-delete-rate','Excluir vigência','Solicita remover o período escolhido de tarifas; confira se o registro é realmente o incorreto.','eliminar vigencia',destructive],
 ['parameters-edit-holiday','Editar feriado','Abre o feriado escolhido para alterar nome ou abrangência. Use a linha da data correta.','editar feriado',repeated()],
 ['parameters-save-holiday','Salvar feriado','Grava as alterações do feriado em edição. Confira a data e a abrangência.','guardar feriado'],
 ['parameters-delete-holiday','Excluir feriado','Solicita a remoção do feriado da data escolhida. Confira os lançamentos envolvidos antes de confirmar.','eliminar feriado',destructive]
]);
local('closing',[
 ['closing-pdf','Abrir PDF A4','Abre o PDF do fechamento selecionado. É preciso ter um fechamento para este mês; confira cliente, contrato e competência.','abrir pdf|descargar pdf del cierre|pdf del cierre|pdf a4|pdf do fechamento|baixar o pdf'],
 ['closing-create','Criar rascunho','Prepara um rascunho quando ainda não existe fechamento para o mês. Use depois de conferir a competência.','crear borrador|crear un borrador'],
 ['closing-review','Enviar para conferência','Avança o rascunho para conferência. Revise as visitas, peças e o total antes de usar. O destaque não envia nada.','enviar a revisión|enviar para revision|conferência'],
 ['closing-bill','Marcar como faturado','Registra a etapa de faturamento após a conferência e os dados externos da fatura. Não use se a fatura ainda não foi emitida.','marcar como facturado|facturar cierre|marcar faturado|faturado'],
 ['closing-whatsapp','Resumo para WhatsApp','Abre o WhatsApp com o resumo pronto para revisão. Use depois de conferir o destinatário e os valores. Não envia sozinho.','resumen whatsapp|enviar resumen por whatsapp'],
 ['closing-status','Entenda as situações do fechamento','Explica as etapas do fechamento. Consulte se não souber a diferença entre rascunho, conferência, faturado e pago.','estados del cierre|situações do fechamento'],
 ['closing-reopen','Reabrir','Solicita reabrir quando o estado permite. Use só para uma correção necessária e informe o motivo; não tente contornar um fechamento pago.','reabrir cierre',{labels:['Reabrir'],sensitive:true}],
 ['closing-save-invoice','Salvar fatura','Grava número, total e data da fatura externa. Confira a fatura emitida e a competência antes de salvar.','guardar factura|registrar factura'],
 ['closing-register-payment','Registrar pagamento','Registra no painel um pagamento já confirmado. Confira o crédito no extrato bancário, valor, referência e histórico para não duplicar. Um comprovante não confirma o crédito.','registrar pago|guardar pago|registrar pagamento|registro de pagamento|registro o pagamento',{labels:['Registrar pagamento'],sensitive:true}],
 ['closing-verify-payment','Verificar situação do pagamento','Relê o estado no servidor quando há resultado pendente ou incerto. Prefira verificar o histórico antes de reenviar ou registrar de novo.','verificar pago|actualizar historial de pago',{labels:['Verificar situação','Verificar situação do pagamento','Tentar verificar novamente','Tentar atualizar o histórico','Tentar carregar o pagamento novamente']}],
 ['closing-resend-payment','Reenviar o mesmo pagamento','Repete a mesma tentativa quando o painel oferece essa recuperação. Não crie outro pagamento enquanto o estado anterior não estiver confirmado.','reenviar el mismo pago',{labels:['Reenviar o mesmo pagamento'],sensitive:true}],
 ['closing-release-payment','Liberar novo registro','Só libera outro registro se a rotina de verificação confirmar que é apropriado. Confira o extrato e o histórico antes de usar.','liberar nuevo registro de pago',{labels:['Liberar novo registro'],sensitive:true}],
 ['closing-add-cnpj','Adicionar/Corrigir CNPJ do cliente','Abre o cadastro para corrigir o CNPJ exigido pelo registro. Confira o documento do cliente; não envie CNPJs no chat.','agregar cnpj|corregir cnpj',{labels:['Adicionar CNPJ do cliente','Corrigir CNPJ do cliente']}]
]);
local('history',[
 ['history-filters','Filtros do histórico','Selecionam cliente, contrato, período, modalidade e situação do pagamento sem mudar os registros. Use para localizar uma competência.','filtrar historial|filtrar histórico',{}],
 ['history-clear','Limpar filtros','Restaura os filtros do histórico para voltar à lista geral. Não exclui dados.','limpiar filtros|quitar filtros'],
 ['history-client-filter','Remover filtro do cliente','Volta a mostrar os outros clientes, mantendo os demais filtros. Use quando terminar de consultar um cliente.','quitar filtro del cliente',{labels:['Remover filtro','Limpar filtro']}],
 ['history-open-month','Abrir mês','Abre o fechamento da linha escolhida. Confira o cliente e o mês na tabela para não abrir outro registro.','abrir mes del historial|abrir mês',repeated(['Abrir mês'])],
 ['history-pdf','PDF do histórico','Abre o PDF disponível na competência da linha escolhida. Use para consultar um fechamento anterior.','pdf del historial|descargar pdf anterior|baixar pdf interno|pdf de fechamento antigo|baixar pdf antigo',repeated(['PDF A4','Abrir PDF','Abrir PDF A4'])],
 ['history-photos','Fotos no histórico','Permite consultar as fotos associadas quando disponíveis. Use a competência e o atendimento corretos.','fotos del historial',note]
]);
local('trash',[
 ['trash-restore','Restaurar','Devolve o item escolhido se não houver impedimento. Para contrato de cliente na lixeira, restaure primeiro o cliente.','recuperar de la papelera',repeated(['Restaurar'])],
 ['trash-purge-all','Esvaziar toda a lixeira','Apaga definitivamente os itens elegíveis. Só use com autorização e após conferir o que será perdido; esta orientação não recomenda esvaziá-la.','vaciar toda la papelera|esvaziar a lixeira|esvaziar lixeira|limpar a lixeira',destructive],
 ['trash-purge-clients','Esvaziar clientes','Remove em definitivo os clientes elegíveis na lixeira. Confira os itens e seus vínculos; não há restauração pela tela depois.','vaciar clientes de la papelera',destructive],
 ['trash-purge-contracts','Esvaziar contratos','Remove em definitivo os contratos elegíveis na lixeira. Revise a lista antes de qualquer confirmação.','vaciar contratos de la papelera',destructive],
 ['trash-audit','Carregar mais','Mostra mais eventos de auditoria da lixeira quando disponíveis. É apenas uma consulta.','cargar más auditoría|ver mais auditoria']
]);
local('account',[
 ['account-profile','Salvar dados','Grava o perfil da conta. Se houver troca de e-mail, siga a confirmação de senha indicada no formulário.','guardar perfil|salvar perfil|alterar e-mail'],
 ['account-password','Alterar senha','Troca a senha após validar a senha atual e os campos. Digite as senhas apenas no formulário, nunca no chat.','cambiar contraseña|trocar senha|trocar minha senha|mudar minha senha|alterar minha senha|trocar a senha|mudar a senha'],
 ['account-session','Encerrar sessão','Revoga a sessão escolhida. Identifique o dispositivo antes de agir; encerrar a atual também sai do painel. Sessões vencidas não aparecem numa carga nova da página; se ela já estava aberta ao vencer, a sessão aparece marcada como expirada e sem botão de encerrar.','cerrar otra sesión|revogar sessão|encerrar',{requiresRecord:true,sensitive:true}],
 ['account-mfa','Ativar verificação em duas etapas','Começa a configuração de autenticação adicional. Tenha o aplicativo autenticador e guarde os códigos de recuperação fora do chat.','activar dos factores|ativar mfa|activar 2fa|verificação em duas etapas|ativar duas etapas|autenticação em duas etapas'],
 ['account-mfa-confirm','Confirmar ativação','Valida o código do autenticador e conclui a configuração. Só confirme quando o aplicativo estiver pronto; não compartilhe o código.','confirmar activación de mfa',note],
 ['account-recovery','Gerar novos códigos de recuperação','Inicia a troca dos códigos de recuperação. Guarde os novos em local seguro e não cole nenhum código aqui.','generar códigos de recuperación|novos códigos de recuperação|gerar novos códigos'],
 ['account-copy-recovery','Copiar códigos','Copia os códigos para armazenamento privado. Não compartilhe os códigos na conversa.','copiar códigos de recuperación',note],
 ['account-mfa-disable','Desativar verificação','Remove a proteção adicional depois de verificar a senha. Use apenas se for necessário e confirme o impacto na segurança.','desactivar dos factores',{labels:['Desativar verificação'],sensitive:true}]
]);
local('support',[
 ['support-guide-pdf','Baixar guia em PDF','Baixa o guia oficial da Central Noturna. Use para revisar os fluxos fora da tela.','descargar manual|descargar guía pdf|manual en pdf|baixar o guia|baixar guia|guia em pdf|descargar guía|guia'],
 ['support-prompt-save','Salvar instruções','Ativa uma nova versão do Prompt Mestre com a senha atual. Use depois de testar o texto.','salvar instruções|guardar instruções|prompt mestre'],
 ['support-prompt-test','Testar sem salvar','Envia uma versão candidata ao provedor sem ativá-la e sem tocar na versão em uso.','testar instruções|provar prompt|prompt sem salvar'],
 ['support-prompt-draft','Carregar como rascunho','Traz uma versão anterior para o campo sem ativá-la. Use para revisar e testar antes de restaurar.','carregar rascunho|revisar versão|versão como rascunho'],
 ['support-prompt-restore','Restaurar versão','Reativa uma versão anterior do Prompt Mestre com a senha atual e cria uma versão nova, sem apagar o histórico.','restaurar versão|voltar instruções|prompt anterior'],
 ['support-command-tutorial','Tutorial do módulo','Abre o tutorial da mascote no módulo atual. Use quando quiser aprender o fluxo passo a passo.','tutorial do módulo|abrir tutorial|como usar o módulo'],
 ['support-command-entries','Comando Mostrar Lançamentos','Abre o módulo Lançamentos sem usar IA. Use para lançar ou conferir visitas e peças do cliente selecionado.','comando mostrar lançamentos|abrir lançamentos pelo comando|comando lançamentos'],
 ['support-command-free','Modo livre (IA)','Liga o modo livre do chat para uma pergunta aberta. A pergunta não sai do servidor; só intenção, idioma e fatos.','modo livre|pergunta aberta|chat com ia'],
 ['support-config','Iniciar configuração','Inicia a configuração de DeepSeek para quem tem permissão. Prepare a chave e faça os testes no formulário, não no chat.','configurar deepseek|conectar deepseek|configurar a chave|chave do deepseek|configurar chave do deepseek'],
 ['support-key','Trocar chave','Substitui a chave do provedor pelo fluxo autorizado. Use em caso de rotação ou credencial inválida; nunca cole uma chave no chat.','cambiar clave deepseek|rotar chave'],
 ['support-ai-on','Ativar IA','Habilita a assistência depois que o provedor estiver configurado. Use quando a configuração estiver pronta.','activar ia|habilitar deepseek'],
 ['support-ai-off','Desativar IA','Desabilita a assistência. Não é necessário remover a credencial se a intenção for só pausar.','desactivar ia|pausar deepseek|desativar a ia|desativo a ia|desligar a ia'],
 ['support-probe-text','Testar texto','Verifica a resposta de texto do modelo selecionado neste assistente. Faça o teste antes de salvar.','probar texto', {labels:['Testar texto','Testar texto novamente']}],
 ['support-probe-vision','Testar visão','Verifica se o modelo interpreta a imagem de teste do assistente. Não use fotos de clientes.','probar visión|testar imagem',{labels:['Testar visão','Testar visão novamente']}],
 ['support-config-save','Salvar configuração','Aplica a configuração depois de validar a chave, escolher o modelo e aprovar os testes do assistente.','guardar configuración deepseek'],
 ['support-mascot-toggle','Exibir mascote','Mostra ou oculta a mascote na sua sessão, se o suporte estiver disponível.','mostrar mascota|ocultar mascota|activar mascota|esconder a mascote|escondo a mascote|ocultar a mascote|ocultar mascote',{selectors:['input[role="switch"]']}],
 ['support-name','Salvar nome','Salva o apelido escolhido para a mascote. Use depois de preencher o campo de nome.','guardar nombre de mascota|nombrar mascota|mudar o nome da mascote|mudo o nome da mascote|trocar o nome da mascote']
]);
local('support',[
 ['support-validate-key','Validar e avançar','Valida a chave com o provedor mediante confirmação de senha da sua conta. Nunca envie a chave ou a senha no chat.','validar clave'],
 ['support-select-model','Modelo DeepSeek','Escolhe o modelo para testar. Trocar o modelo exige novos testes antes de salvar.','seleccionar modelo|elegir modelo',note],
 ['support-remove-key','Remover configuração','Remove a configuração do provedor após a confirmação autorizada; prefira desativar se quiser apenas pausar.','remover clave deepseek|eliminar configuración deepseek|remover chave',destructive],
 ['support-contact','Contato do suporte','Abre o canal informado pelo suporte. Use se os avisos e verificações do painel não resolverem a dúvida.','contactar con soporte|falar com suporte|falar com o suporte|falo com o suporte|suporte técnico',note]
]);
local('parameters',[
 ['parameters-save-contract','Salvar contrato','Grava o contrato em edição para o cliente selecionado. Confira as alterações e o prazo de pagamento.','guardar cambios del contrato',{labels:['Salvar contrato','Salvar alterações']}],
 ['parameters-search-client','Buscar cliente','Localiza clientes por nome ou CNPJ. Use a busca quando houver várias linhas; não cole documentos no chat.','buscar cliente|filtrar clientes',note],
 ['parameters-cancel-client','Cancelar edição de cliente','Descarta as alterações não salvas do cliente em edição. Use se escolheu o cliente errado.','cancelar edición de cliente'],
 ['parameters-cancel-contract','Cancelar edição de contrato','Sai da edição do contrato sem salvar alterações. Confira o contrato selecionado antes de recomeçar.','cancelar edición de contrato'],
 ['parameters-cancel-rate','Cancelar edição de vigência','Fecha o formulário da vigência em edição sem gravar as mudanças.','cancelar edición de vigencia'],
 ['parameters-cancel-holiday','Cancelar edição de feriado','Fecha o formulário do feriado em edição sem gravar as mudanças.','cancelar edición de feriado']
]);
local('closing',[
 ['closing-confirm-bank','Confirmação de crédito','Marca no formulário que você confirmou o crédito no banco e revisou o histórico. Não substitui a conferência real; em caso de dúvida não avance.','confirmar crédito no banco|confirmar abono bancario',note],
 ['closing-confirm-pending','Confirmação de registro pendente','Confirma a condição indicada no formulário. Confira o histórico e só avance se estiver de acordo com o aviso real exibido.','confirmar pago pendiente',note]
]);
local('account',[
 ['account-regenerate-confirm','Gerar códigos','Conclui a renovação dos códigos de recuperação após a validação pedida pelo painel. Guarde os novos de forma privada.','confirmar generación de códigos',note]
]);
local('*',[
 ['global-account','Abrir minha conta','Abre o perfil, segurança e sessões da sua conta. Use para alterar seus próprios dados.','abrir mi cuenta|ver mi cuenta',{global:true}],
 ['global-notification-close','Fechar notificações','Fecha a lista de avisos sem descartar os itens.','cerrar notificaciones',{global:true}],
 ['global-notification-retry','Atualizar notificações','Tenta reler os avisos quando a primeira consulta falha.','reintentar notificaciones',{global:true}],
 ['global-reauth','Entrar novamente','Pede uma nova autenticação. Digite suas credenciais somente no formulário oficial.','volver a iniciar sesión',note],
 ['global-payment-continue','Continuar navegando mesmo assim','Permite sair da tela sem confirmar um pagamento pendente. Ao voltar, releia o histórico antes de tentar novamente.','continuar navegando con pago pendiente',note],
 ['global-payment-exit','Sair mesmo assim','Encerra a sessão mesmo com um pagamento não confirmado. Ao voltar, verifique o histórico antes de repetir o registro.','salir con pago pendiente',note],
 ['global-retry-scope','Tentar atualizar clientes e contratos novamente','Repete a leitura dos clientes e contratos quando o painel apresenta um erro de carregamento.','reintentar cargar clientes|recargar contratos'],
 ['global-help-close','Fechar ajuda','Fecha a janela de ajuda sem modificar a tela de trabalho.','cerrar ayuda',note],
 ['global-help-understood','Entendi','Fecha a mensagem informativa; não executa a ação de um diálogo de confirmação.','entendido',note],
 ['login-confirm','Confirmar código','Valida o código da autenticação em duas etapas. Nunca envie o código no chat.','confirmar código de acceso',note],
 ['login-app-code','Usar código do aplicativo','Volta a usar um código do aplicativo autenticador.','usar código de la aplicación',note],
 ['login-recovery-code','Usar código de recuperação','Usa a alternativa de recuperação quando o aplicativo está indisponível. Guarde os códigos em privado.','usar código de recuperación',note],
 ['login-back','Voltar ao login','Volta ao formulário de acesso sem concluir a verificação atual.','volver al inicio de sesión',note],
 ['login-enter','Entrar','Envia o formulário de acesso oficial. A mascote só está disponível dentro de uma sessão autenticada.','iniciar sesión',note],
 ['login-forgot-password','Esqueci minha senha','Abre a recuperação de senha. Este link só aparece no login depois que o servidor recusa tentativas demais (429); nele você confirma um código da verificação em duas etapas ou segue as instruções para redefinir pelo celular autorizado no aplicativo Android.','recuperar senha|olvidé mi contraseña|esqueci a senha',note],
 ['password-recovery-verify','Verificar código','Confere o e-mail e o código do aplicativo autenticador ou um código de recuperação e libera, por 10 minutos, a escolha da nova senha. Nunca envie o código no chat.','verificar código de recuperação|confirmar código para redefinir a senha',note],
 ['password-recovery-reset','Salvar nova senha','Grava a nova senha da recuperação e entra no painel com a sessão nova; os outros acessos abertos são encerrados. Digite a senha apenas no formulário.','salvar a nova senha|redefinir a senha|guardar contraseña nueva',note],
 ['password-recovery-restart','Começar novamente com outro código','Descarta o pedido de redefinição atual e volta ao passo do código, sem trocar a senha.','começar novamente a recuperação|reiniciar recuperación de contraseña',note],
 ['mascot-chat-open','Abrir mascote','Abre o chat da mascote. Use para perguntar sobre o painel.','abrir chat de mascota',note],
 ['mascot-chat-close','Fechar mascote','Fecha a conversa. Não cancela nem executa ações do painel.','cerrar chat de mascota',note],
 ['mascot-chat-send','Enviar pergunta','Envia uma pergunta para a mascote. Evite dados de clientes, credenciais ou comprovantes.','enviar pregunta',note],
 ['mascot-show-control','Mostrar controle','Para um módulo do menu, abre esse módulo; para qualquer outro controle, só destaca a opção, sem clicar nem executar a ação.','mostrar control',note],
 ['mascot-radar-close','Fechar radar','Fecha o painel de pendências detectadas; não resolve nem ignora pendências do sistema.','cerrar radar',note],
 ['mascot-radar-open-closing','Abrir Fechamento pelo aviso','Abre o fechamento relacionado à pendência em foco. Confira o cliente, contrato e mês.','abrir cierre desde aviso',note],
 ['mascot-radar-link','Abrir item do radar','Abre o contrato ou a competência relacionada à pendência selecionada.','abrir aviso del radar',note],
 ['mascot-notice-close','Fechar aviso da mascote','Oculta o lembrete atual sem alterar o estado no painel.','cerrar aviso de mascota',note]
]);
local('account',[
 ['account-recovery-confirm','Confirmar códigos de recuperação','Confirma que você guardou os códigos em um lugar privado; o painel pode pedir que entre novamente.','confirmar códigos de recuperación|já salvei sair',note],
 ['account-recovery-discard','Descartar códigos exibidos','Fecha a apresentação dos códigos, sem enviá-los a ninguém. Confira se os guardou antes.','descartar códigos',note],
 ['account-session-current','Encerrar e sair','Encerra a sessão em uso e retorna à tela de acesso. Use ao terminar, depois de salvar seu trabalho.','cerrar sesión actual|cerrar esta sesión',{sensitive:true}],
 ['account-retry-sessions','Tentar carregar sessões novamente','Repete a consulta da lista de sessões, sem encerrar nenhuma.','recargar sesiones'],
 ['account-device-revoke','Revogar autorização','Abre a revogação do dispositivo escolhido: com a senha atual confirmada, aquele celular perde a autorização para redefinir sua senha pela impressão digital ou pelo rosto. Confira o dispositivo antes de agir.','revogar dispositivo|revocar dispositivo autorizado',{labels:['Revogar autorização'],requiresRecord:true,sensitive:true}],
 ['account-device-revoke-confirm','Confirmar revogação','Conclui a revogação do dispositivo depois de conferir a senha atual digitada no formulário. Nunca digite a senha no chat.','confirmar revogação do dispositivo',note],
 ['account-device-revoke-cancel','Cancelar revogação do dispositivo','Fecha o pedido de senha da revogação sem revogar nada.','cancelar revogação'],
 ['account-retry-devices','Tentar carregar dispositivos novamente','Repete a consulta da lista de dispositivos autorizados para recuperar a senha, sem revogar nenhum.','recargar dispositivos autorizados'],
 ['account-authenticator','Abrir no aplicativo autenticador','Abre a configuração no seu aplicativo de autenticação. Não cole o segredo ou o QR na conversa.','abrir autenticador',note],
 ['account-mfa-cancel','Cancelar configuração da verificação','Sai da preparação da verificação sem concluir a ativação.','cancelar autenticación de dos factores']
]);
local('closing',[
 ['closing-advance','Avançar fechamento','Avança para a próxima etapa exibida. Confira a ação e os dados antes de confirmar; não substitui a confirmação bancária.','avanzar cierre']
]);
local('entries',[
 ['entries-close-parts','Fechar peças','Fecha a seção de peças da visita selecionada. Não remove dados.','cerrar piezas',repeated()],
 ['entries-cancel-part','Cancelar edição da peça','Sai da edição da peça sem salvar as alterações ainda em tela.','cancelar edición de pieza'],
 ['entries-retry-photo','Tentar carregar a foto novamente','Repete o carregamento da foto que não apareceu. Não envia nem exclui a imagem.','recargar foto',{...repeated(),screens:['equipment']}],
 ['entries-photo-close','Fechar visualizador de fotos','Fecha a foto ampliada. Você também pode usar Escape no visualizador.','cerrar visor de fotos',note],
 ['entries-photo-download','Baixar foto','Baixa a foto ampliada para o aparelho. Use quando precisar guardar ou compartilhar a evidência da peça.','baixar foto|descargar foto',note],
]);
for(const [key,label,alias,hint] of [
 ['all','Todas','todas las máquinas','mostra a frota completa'],
 ['flow','Linha / Flow','línea de producción','filtra equipamentos de produção e embalagem'],
 ['fria','Refrigeração','refrigeración','filtra equipamentos de refrigeração'],
 ['other','Outros','otros equipos','filtra máquinas de apoio e utilidades'],
 ['existing','Categoria existente','categoría existente','mostra uma categoria já cadastrada no painel']
]) add('equipment','equipment-filter-'+key,label,'Este filtro '+hint+' sem alterar os cadastros.',alias,key==='existing'?{requiresRecord:true}:{});
local('history',[
 ['history-whatsapp','Resumo para WhatsApp no Histórico','Abre um resumo da competência escolhida no WhatsApp para revisão. Não envia sozinho. Confira a linha e o destinatário.','resumen whatsapp del historial',repeated()],
 ['history-client','Histórico do cliente','Aplica o filtro do cliente da linha escolhida. Não altera seu cadastro.','historial del cliente',repeated()]
]);
local('parameters',[
 ['parameters-select-client','Selecionar cliente em Parâmetros','Seleciona o cliente da linha para gerenciar seus contratos. Se houver vários clientes, escolha a linha correta.','selecionar cliente em parâmetros|seleccionar cliente en parámetros',repeated()],
 ['parameters-select-contract','Selecionar contrato em Parâmetros','Ativa o contrato escolhido na lista para gerenciar suas vigências. Não modifica o contrato.','selecionar contrato em parâmetros|seleccionar contrato en parámetros',repeated()],
 ['parameters-accumulated-month','Abrir mês no acumulado do cliente','Abre o fechamento do mês escolhido no painel Acumulado do cliente, no Histórico. Confira o mês na barra antes de abrir.','abrir mes del acumulado del cliente|abrir mês no acumulado',repeated()],
 ['parameters-retry-holiday','Verificar feriados novamente','Repete a verificação de feriados quando a leitura automática falha. Não altera datas cadastradas.','verificar feriados de nuevo']
]);
local('support',[
 ['support-radar-open','Abrir o Radar de pendências','Abre o Radar de pendências para mostrar a lista do que precisa de atenção agora. Não altera nada; tocar num item da lista leva à tela dele.','abrir radar de pendencias|abrir radar de pendências'],
 ['support-email','Enviar e-mail ao suporte','Abre seu cliente de e-mail com o contato da equipe de suporte. Revise a mensagem antes de enviar.','enviar correo a soporte'],
 ['support-portfolio','Abrir portfólio profissional','Abre o portfólio profissional do suporte para consulta.','abrir portafolio'],
 ['support-retry','Tentar verificar configuração do DeepSeek novamente','Repete a leitura do estado do provedor. Não altera chave, modelo ou permissões.','reintentar configuración deepseek'],
 ['support-android-download','Baixar aplicativo Android','Baixa o arquivo de instalação (APK) da versão mais nova do aplicativo Android da Central Noturna, servido por este painel. Instale no celular Android e entre com o mesmo e-mail e a mesma senha do painel. Enquanto a primeira versão não é publicada, o botão fica desativado e o cartão avisa que ela está em preparação.','descargar aplicación android|baixar aplicativo android|baixar app|instalar aplicativo'],
 ['support-android-retry','Tentar novamente','Repete a leitura da versão do aplicativo Android no servidor. Não baixa nem instala nada.','reintentar versión de la aplicación',{labels:['Tentar novamente']}],
 ['support-android-notes','Ver novidades','Mostra ou oculta a lista de novidades da versão mais nova do aplicativo Android publicada neste painel. Não baixa nem instala nada; o download continua no botão Baixar aplicativo Android.','ver novedades de la versión|ver novidades|novidades da versão',{labels:['Ver novidades','Ocultar novidades']}],
 ['support-next-model','Avançar após escolher o modelo','Leva o modelo selecionado à etapa de testes. Escolha o modelo antes de avançar.','avanzar al test del modelo'],
 ['support-back-model','Voltar à escolha do modelo','Retorna à seleção do modelo sem aplicar a configuração.','volver a elegir modelo'],
 ['support-next-tests','Avançar após testar o modelo','Vai à revisão final depois que os testes exigidos estão aprovados. Completar esta etapa ainda não aplica as alterações.','avanzar después de los tests del modelo'],
 ['support-confirm','Confirmar alteração no suporte','Confirma a mudança de estado do provedor conforme o formulário. A senha deve ficar apenas no formulário.','confirmar cambio de deepseek',note],
 ['support-cancel','Cancelar configuração do suporte','Cancela a etapa atual e descarta a configuração ainda não aplicada.','cancelar configuración de deepseek']
]);
local('trash',[
 ['trash-restore-client','Restaurar cliente','Restaura o cliente escolhido quando a operação é permitida. Confira a linha correta antes de usar.','restaurar cliente|recuperar cliente|recupero cliente|recuperar cliente da lixeira',repeated()],
 ['trash-restore-contract','Restaurar contrato','Restaura o contrato escolhido. Quando o cliente estiver na lixeira, restaure primeiro o cliente.','restaurar contrato|recuperar contrato',repeated()]
]);
local('*',[
 ['mascot-command','Comandos da mascote','Abre os comandos do chat. Hoje inicia o tutorial guiado do módulo; no futuro reunirá também os anexos e imagens enviados à mascote.','comandos da mascote|abrir comandos|comando tutorial',note],
 ['mascot-tutorial-open','Ver tutorial','Inicia o tutorial guiado do módulo atual. Ele destaca os controles e explica cada passo; não executa ações.','ver tutorial|iniciar tutorial',note],
 ['mascot-tutorial-dismiss','Agora não','Dispensa o convite do tutorial nesta sessão. Você pode abri-lo depois com /tuto.','agora não|dispensar tutorial',note],
 ['tutorial-prev','Anterior','Volta ao passo anterior do tutorial do módulo sem alterar o painel.','passo anterior|voltar no tutorial',note],
 ['tutorial-next','Seguinte','Avança para o próximo passo do tutorial do módulo sem executar a ação destacada.','próximo passo|avançar no tutorial',note],
 ['tutorial-exit','Sair do tutorial','Encerra o tutorial guiado e mantém o módulo como está.','sair do tutorial|cancelar tutorial',note],
 ['mascot-radar-retry','Tentar atualizar o radar','Repete a leitura do radar de pendências quando ela falha. Não resolve nem ignora pendências.','reintentar radar|atualizar radar',note],
 ['mascot-wait-cancel','Cancelar espera','Encerra a espera por uma resposta da mascote e mantém sua pergunta no campo para enviar de novo.','cancelar espera|cancelar respuesta',note],
 ['support-name-clear','Apagar nome da mascote','Apaga o nome escolhido e volta a chamá-la apenas de a mascote.','borrar nombre de mascota|apagar nome',note],
 ['mascot-naming-dismiss','Agora não nomear','Dispensa por agora o convite para dar um nome à mascote.','agora não nomear|no nombrar ahora',note]
]);
export const controlCatalog=Object.freeze(items);
const here=(e,module)=>e.module===module||e.screens?.includes(module);
export const guideOptions=module=>Object.hasOwn(panelLabels,module)?controlCatalog.filter(e=>here(e,module)||e.module==='*'):[];
export const guideEntry=(module,id)=>guideOptions(module).find(e=>e.id===id);

// The one action the mascot chat may really perform is opening a module from
// the menu: an exact nav-* id for a known panel. Every other control — the
// account trigger, a wizard, a save, a payment, anything destructive — stays
// highlight-only, and the tutorial never navigates: it points at the current
// module's menu entry as one of its steps (aimTutorial does not come through
// the chat guide at all, and this guard keeps it that way if it ever did).
export const paymentNavigationMessage='Não posso trocar de módulo agora: há um pagamento pendente ou não confirmado. Conclua ou verifique esse pagamento, ou use «Continuar navegando mesmo assim» no aviso do painel.';
export function navigationModule(id,source){
 if(source==='tutorial'||typeof id!=='string'||!id.startsWith('nav-'))return null;
 const module=id.slice(4);
 return Object.hasOwn(panelLabels,module)?module:null;
}
/** Try the shell navigation for a chat guide request. Only an explicit true
 *  from the shell is success: a silent refusal (the payment lock) is reported
 *  as blocked so the caller can keep the chat open with one clear message
 *  instead of closing it as if the module had opened. Without a navigation
 *  callback the request degrades to the old visual guide. */
export function attemptGuideNavigation(id,source,navigate){
 const module=navigationModule(id,source);
 if(!module||typeof navigate!=='function')return {kind:'guide'};
 return navigate(module)===true
  ?{kind:'navigated',module}
  :{kind:'blocked',module,message:paymentNavigationMessage};
}

const normalized=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
 .replace(/\b(guardo|salvo)\b/g,'guardar').replace(/\bcreo\b/g,'crear').replace(/\bcrio\b/g,'criar')
 .replace(/\b(edito|altero)\b/g,'editar').replace(/\b(descargo|baixo)\b/g,'descargar');
const articles=/\b(a|o|os|as|um|uma|el|la|los|las|un|una)\b/g;
const withoutArticles=value=>value.replace(articles,' ').replace(/\s+/g,' ').trim();
const has=(text,term)=>Boolean(term)&&(' '+text+' ').includes(' '+term+' ');
const helpful=/\b(onde|donde|mostr(?:a|e|ar|ame|eme)|muestr(?:a|ame|eme)|senal[a-z]*|apont[a-z]*|localiz[a-z]*|indic(?:a|ame|ar|arme)|ubica[a-z]*)\b/;
const explain=/\b(como|cu[aá]ndo|quando|para que|faz|serve|botao|boton|opcao|opcion|usar|uso|cual|qual|que hace|o que|que pasa)\b/;
const shortNames=Object.freeze({
 editar:['parameters-edit-client','parameters-edit-contract','parameters-edit-rate','parameters-edit-holiday','entries-edit','entries-edit-part','equipment-edit'],
 excluir:['parameters-delete-client','parameters-delete-rate','parameters-delete-holiday','entries-remove','entries-remove-part','entries-remove-photo'],
 apagar:['parameters-delete-client','parameters-delete-rate','parameters-delete-holiday','entries-remove','entries-remove-part','entries-remove-photo'],
 salvar:['parameters-save-client','parameters-save-contract','parameters-save-rate','parameters-save-holiday','entries-save','entries-save-part','equipment-save'],
 cancelar:['parameters-cancel-client','parameters-cancel-contract','parameters-cancel-rate','parameters-cancel-holiday','entries-cancel','entries-cancel-part','support-cancel','account-mfa-cancel'],
 fechar:['equipment-close','global-notification-close','entries-photo-close','mascot-chat-close'],
 avancar:['support-next-model','support-next-tests','global-wizard-next','closing-advance'],
 selecionar:['parameters-select-client','parameters-select-contract','scope-client','scope-contract'],
 restaurar:['trash-restore-client','trash-restore-contract']
});
const list=/\b(quais|cuales|que)\b.*\b(botoes|botones|controles|opcoes|opciones)\b.*\b(aqui|tela|pantalla|modulo|disponiveis|disponibles)\b/;

export function interpretControlQuestion(raw,module,lastId){
 const q=normalized(raw), compact=withoutArticles(q);
 if(!q)return null;
 if(list.test(q)||/^(o que posso fazer aqui|que puedo hacer aqui|que puedo hacer en esta pantalla|que opciones tengo|quais opcoes tenho)$/.test(q))return {kind:'list'};
 // Keep proofs, current blockers, totals and requests to perform an operation on the existing read-only path.
 if(/\b(que falta|cuanto|quanto|quais pendencias|diagnostic|saldo)\b/.test(q))return null;
 if(/\b(por que nao|por que no|porque nao|porque no)\b/.test(q)&&!(/\b(botao|boton)\b/.test(q)&&/\b(aparece|vejo|veo|encuentro|encontro)\b/.test(q)))return null;
 // A concept question is not a control hunt: "¿Por qué hace falta el CNPJ al
 // registrar un cliente?" used to match the Registrar (feriado) alias and answer
 // about holidays. Business concepts belong to the reviewed local answers, in
 // Spanish or Portuguese alike, unless a place/button is explicitly asked for.
 if(/\b(cnpj|cpf|pix|comprovante|comprobante)\b/.test(q)&&!/\b(botao|boton|onde|donde|mostr\w*|muestr\w*)\b/.test(q)
   &&!controlCatalog.some(entry=>has(q,normalized(entry.label))))return null;
 if(/\b(por que|porque|hace falta|faz falta|que significa|o que significa|qual a diferenca|cual es la diferencia)\b/.test(q)&&!/\b(botao|boton|onde|donde)\b/.test(q))return null;
 const wantsPlace=helpful.test(q)||/^(cual|qual) (?:es|e) (?:el |o )?bot(?:on|ao)\b/.test(q);
 // «Quero/preciso + infinitivo» es la forma natural de pedir una opción en
 // portugués («quero baixar o guia»); sin esto la pregunta ni siquiera puntuaba.
 const wantsAction=/\b(quero|preciso|gostaria|queria|necessito)\b/.test(q);
 if(/^(o que faz este botao|que hace este boton|para que serve esse botao|para que sirve este boton)$/.test(q)){
   const entry=lastId&&guideEntry(module,lastId);
   return entry?{kind:'explain',entry}:{kind:'list'};
 }
 if(wantsPlace&&/^(onde fica|onde esta|donde queda|donde esta|mostre|muestrame|senalalo|onde|donde)$/.test(q)){
   const entry=lastId&&guideEntry(module,lastId);
   return entry?{kind:'locate',entry}:null;
 }
 const exactHere=!wantsPlace&&!explain.test(q)&&guideOptions(module).some(e=>normalized(e.label)===q||e.aliases.some(alias=>normalized(alias)===q));
 const compactName=withoutArticles(q.replace(/^(?:onde(?: fica| esta| encontro| diz)?|donde(?: queda| esta| encuentro| dice)?|mostre|muestrame|para que serve|para que sirve|que hace)\s+/, ''))
  .replace(/^(?:botao|boton|opcao|opcion)\s+(?:de\s+)?/,'');
 const short=Object.hasOwn(shortNames,compactName)?shortNames[compactName]:null;
 if(short){
   const entries=short.map(id=>guideEntry(module,id)).filter(Boolean);
   if(entries.length)return {kind:'choose',entries,locate:wantsPlace};
 }
 if(!wantsPlace&&!explain.test(q)&&!exactHere&&!wantsAction)return null;
 if(/^(puedes|pode|faz|haz|executa|execute|clica|pulsa)\b/.test(q)&&!wantsPlace)return null;
 const byExact=guideOptions(module).filter(entry=>{
   const name=normalized(entry.label);
   const tail=withoutArticles(q).replace(/^(?:para que serve|para que sirve|para que es|que hace|o que faz)\s+(?:(?:botao|boton|opcao|opcion)\s+(?:de\s+)?)?/,'');
   return name===q||withoutArticles(name)===tail;
 });
 if(byExact.length===1)return {kind:wantsPlace?'locate':'explain',entry:byExact[0]};
 const candidates=controlCatalog.flatMap(entry=>{
   const exact=[entry.label,...entry.aliases].map(normalized);
   const scores=exact.flatMap((term,i)=>has(q,term)||has(compact,withoutArticles(term))?
      [term.split(' ').length*5+term.length/100+(i===0?.25:0)]:[]);
   return scores.length?[{entry,score:Math.max(...scores)}]:[];
 });
 if(!candidates.length)return null;
 // La navegación es el recurso, no el premio: si el operador ya está en el
 // módulo que una entrada nav-* abre, o un control de esta pantalla puntúa a
 // menos de una palabra de ella, la entrada de menú se aparta. «Como marco o
 // fechamento como faturado?» desde Fechamento localizaba el propio menú de
 // Fechamento en vez de Marcar como faturado.
 const isNav=entry=>entry.id.startsWith('nav-');
 for(const candidate of candidates)if(isNav(candidate.entry)){
   if(candidate.entry.id==='nav-'+module)candidate.score-=10;
   else if(candidates.some(other=>!isNav(other.entry)&&here(other.entry,module)&&other.score>=candidate.score-5.15))candidate.score-=5.15;
 }
 candidates.sort((a,b)=>b.score-a.score);
 const best=candidates[0].score;
 const tied=candidates.filter(c=>c.score>=best-.14);
 const inModule=tied.filter(c=>here(c.entry,module));
 const globals=tied.filter(c=>c.entry.module==='*');
 const winners=inModule.length?inModule:globals.length?globals:tied;
 if(winners.length!==1)return {kind:'clarify',labels:[...new Set(winners.map(({entry})=>entry.label))].slice(0,5)};
 return {kind:wantsPlace?'locate':'explain',entry:winners[0].entry};
}

export const operationalControl=Object.freeze({
 create_closing:'closing-create',review_draft:'closing-review',register_invoice:'closing-save-invoice',
 invoice_below_total:'closing-save-invoice',
 mark_billed:'closing-bill',link_equipment:'entries-link-machine',register_part:'entries-add-part'
});

export function controlReply(match,module,inspect,options={}){
 if(!match)return null;
 if(match.kind==='list'){
   const entries=guideOptions(module).filter(e=>!e.sensitive&&!e.explainOnly&&inspect(e.id).status==='ready');
   const local=entries.filter(e=>here(e,module)), other=entries.filter(e=>e.module==='*'&&!e.global);
   const labels=[...local,...other].slice(0,10).map(e=>e.label);
   return {question:'Opções disponíveis nesta tela',answer:labels.length
     ?'Nesta tela, posso indicar: '+labels.join('; ')+'. Pergunte para que serve um desses controles ou onde ele fica.'
     :'Não encontrei um controle disponível para indicar nesta tela. Diga qual tarefa você quer fazer.'};
 }
 if(match.kind==='choose'){
   const ready=match.entries.filter(entry=>!entry.sensitive&&!entry.explainOnly&&inspect(entry.id).status==='ready');
   if(ready.length===1)return controlReply({kind:match.locate?'locate':'explain',entry:ready[0]},module,inspect,options);
   return controlReply({kind:'clarify',labels:(ready.length?ready:match.entries).map(e=>e.label).slice(0,6)},module,inspect,options);
 }
 if(match.kind==='clarify')return {question:'Localizar um controle',reason:'clarify',answer:
    'Qual opção você quer dizer: '+match.labels.join(', ')+'? Diga o nome do botão ou a tela.'};
 const {entry}=match;
 const question=entry.label;
 if(entry.module!=='*'&&!here(entry,module)){
   const nav='nav-'+entry.module;
   // Under the payment lock the menu entry is aria-disabled, so no Mostrar
   // button can be offered; say why in this same answer instead of telling
   // the operator to open a module the shell will refuse.
   if(options.navigationBlocked&&navigationModule(nav))return {question,
     answer:entry.tip+' Ele fica em '+panelLabels[entry.module]+'. '+paymentNavigationMessage};
   // Opening the module goes through the shell, not through the menu node,
   // so it does not depend on the rail being visible in this viewport.
   const control=navigationModule(nav)?nav:inspect(nav).status==='ready'?nav:null;
   return {question,control,
     answer:entry.tip+' Ele fica em '+panelLabels[entry.module]+'. Abra esse módulo para eu conferir se a opção está disponível.'};
 }
 if(entry.explainOnly)return {question,answer:entry.tip+(match.kind==='locate'?' Para evitar orientar uma ação ou registro errado, explico este controle sem marcá-lo.':'')};
 // A menu entry is opened through the shell navigation, never highlighted
 // from the chat, so its DOM node is not inspected at all: under the payment
 // lock it would only read as a generic disabled control. Name the real
 // blocker, offer no guide and no button, and the chat stays open with this
 // single answer. Other disabled controls keep their own explanation below.
 if(navigationModule(entry.id))return options.navigationBlocked
  ?{question,answer:entry.tip+' '+paymentNavigationMessage}
  :{question,answer:entry.tip,control:entry.id,guide:match.kind==='locate'?entry.id:null};
 const state=inspect(entry.id).status;
 if(state==='ready'){
   return {question,answer:entry.tip,control:entry.id,guide:match.kind==='locate'?entry.id:null};
 }
 const detail=state==='ambiguous'
  ?'Há mais de uma opção desse tipo na tela. Selecione ou filtre o registro correto; não vou apontar para uma linha ao acaso.'
  :state==='disabled'
   ?'Nesta tela, o controle está desabilitado agora. Confira o estado do registro e os avisos exibidos no formulário.'
   :entry.requiresRecord
    ?'Não encontrei esse controle disponível nesta vista. Abra a linha ou detalhe do registro correto.'
    :'Não encontrei esse controle disponível nesta vista. Confira a etapa do fluxo, a seleção e suas permissões.';
 return {question,answer:entry.tip+' '+detail};
}
