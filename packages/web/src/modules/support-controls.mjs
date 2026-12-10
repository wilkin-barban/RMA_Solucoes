// First-party support knowledge only. Labels identify controls, never customer data.
export const panelLabels=Object.freeze({overview:'Visão geral',entries:'Lançamentos',equipment:'Equipamentos',
 parameters:'Parâmetros',closing:'Fechamento',history:'Histórico',trash:'Lixeira',account:'Minha conta',support:'Soporte'});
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
 add('*','nav-'+module,label,'Abre o módulo '+label+'. Use para trocar de tela.', 'abrir '+label+'|ir para '+label+'|ir a '+label+'|ir al módulo '+label+(module==='support'?'|abrir suporte|ir para o suporte':''),{global:true});
}
local('*',[
 ['global-notifications','Notificações','Abre avisos do painel. Revise cada aviso e abra o contrato ou fechamento relacionado quando precisar.','campana de notificaciones|notificaciones',{global:true}],
 ['global-logout','Sair','Encerra a sessão atual. Use ao terminar o trabalho, depois de conferir que não há alterações pendentes.','cerrar sesión|salir de la cuenta',{global:true}],
 ['scope-client','Seletor de cliente','Troca o cliente em foco. Confirme o cliente antes de consultar ou registrar algo.','selecionar cliente|seleccionar cliente|selector de cliente',{ids:['scope-client']}],
 ['scope-contract','Seletor de contrato','Troca o contrato do cliente em foco, sem editar o cadastro. Se não houver contrato, cadastre um em Parâmetros.','selecionar contrato|seleccionar contrato|selector de contrato',{ids:['scope-contract']}],
 ['scope-month','Seletor de mês','Mostra os dados da competência selecionada. Confira o mês antes de lançar visitas, peças ou consultar um fechamento.','selecionar mes|seleccionar mes|selector de mes|cambiar el mes',{ids:['scope-month']}],
 ['global-help','Ajuda do módulo','Mostra o guia da tela atual. Use quando precisar rever um procedimento ou o significado de um campo.','ajuda da tela|ayuda del modulo',{labels:['Ajuda'], titles:['Ajuda']}],
 ['global-retry','Tentar novamente','Repete a leitura que falhou. Use após conferir a conexão; se o aviso for sobre pagamento, leia a instrução de verificação antes de repetir qualquer registro.','reintentar|tentar de novo',{labels:['Tentar novamente','Tentar atualizar clientes e contratos novamente']}],
 ['global-notification-closing','Abrir fechamento da notificação','Abre o fechamento relacionado ao aviso escolhido. Use quando quiser ver o contexto daquele aviso.','abrir cierre de la notificación',{...note}],
 ['global-notification-contract','Abrir contrato da notificação','Abre o contrato relacionado ao aviso escolhido. Revise o aviso antes de navegar.','abrir contrato de la notificación',{...note}],
 ['global-dismiss-notification','Dispensar notificação','Retira o aviso da lista. Dispense depois de lê-lo; isso não resolve a pendência que o originou.','descartar notificación|dispensar aviso',{...note}],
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
 ['overview-history','Abrir histórico','Abre o Histórico para consultar competências anteriores. Use para comparar um mês ou localizar um PDF anterior.','abrir historial|ver historial'],
 ['overview-status','Entenda as situações do fechamento','Explica as etapas do fechamento. Consulte se não souber a diferença entre rascunho, conferência, faturado e pago.','estados del cierre|situações do fechamento'],
 ['overview-calculation','Como o valor é calculado','Mostra a memória de cálculo do contrato e da competência. Use para conferir os componentes sem modificar valores.','memoria de cálculo|desglose del cálculo',{labels:['Como o valor é calculado'],explainOnly:true}],
 ['overview-parts','Lançamentos › Peças','Leva ao módulo onde as peças são vinculadas aos atendimentos. Use para conferir a origem do custo apresentado.','detalle del costo de piezas']
]);
local('entries',[
 ['entries-new','Novo atendimento','Localiza o formulário de lançamento. Selecione cliente, contrato e mês antes de registrar a visita.','formulario de visita|nuevo atendimiento'],
 ['entries-save','Registrar lançamento','Grava a visita ou a edição preparada. Confira data, horário, pausas e máquinas; um mês fechado pode bloquear o envio.','guardar visita|registrar visita|registrar atendimento|salvar lançamento',{labels:['Registrar lançamento','Salvar lançamento','Registrar atendimento','Adicionar lançamento']}],
 ['entries-cancel','Cancelar edição','Sai da edição da visita sem salvar as alterações ainda em tela. Use se abriu a visita errada.','cancelar edición de visita'],
 ['entries-parts','Peças do lançamento','Expande as peças e fotos daquela visita. Use a linha da visita correta antes de adicionar ou editar peças.','piezas de la visita|ver peças|abrir peças',repeated(['Peças','Fechar peças'])],
 ['entries-edit','Editar lançamento','Abre a visita escolhida para corrigir os dados. Confira a linha e se a competência está liberada.','editar visita|corregir visita',repeated(['Editar'])],
 ['entries-remove','Excluir lançamento','Solicita a exclusão da visita escolhida. Confira o registro e o fechamento antes de qualquer ação.','eliminar visita|excluir visita',{titles:['Excluir lançamento'],requiresRecord:true,sensitive:true}],
 ['entries-recalculate','Recalcular valor','Tenta reler o valor da visita quando o cálculo não carregou; não substitui a conferência das tarifas.','recalcular importe de visita',{labels:['Erro · recalcular'],requiresRecord:true}],
 ['entries-link-machine','Editar lançamento e associar máquina','Abre o lançamento para vincular uma máquina do cliente. Use antes de adicionar peça quando nenhuma máquina está vinculada.','asociar máquina a visita|vincular máquina ao atendimento'],
 ['entries-add-part','Adicionar peça','Grava uma nova peça na visita selecionada. Informe nome, custo e máquina; a competência precisa permitir alterações.','agregar pieza|añadir pieza|cadastrar peça'],
 ['entries-save-part','Salvar peça','Grava as alterações da peça em edição. Revise custo e máquina antes de salvar.','guardar cambios de pieza'],
 ['entries-edit-part','Editar peça','Carrega uma peça específica para edição. Escolha a peça na visita correta.','editar pieza',repeated(['Editar peça'])],
 ['entries-remove-part','Excluir peça','Solicita a exclusão da peça escolhida. Confira a peça e o impacto no fechamento; não confirme em dúvida.','eliminar pieza',{labels:['Excluir peça'],requiresRecord:true,sensitive:true}],
 ['entries-part-machine','Máquina da peça','Vincula a peça a uma das máquinas disponíveis para a visita. Use antes de salvar a peça.','selector de máquina de la pieza|máquina da peça',{selectors:['select.parts-machine-select']}],
 ['entries-photo','Ampliar foto','Abre a foto da visita ou peça em tamanho maior. Use quando precisar conferir um detalhe, sem alterar o registro.','ampliar foto|zoom da foto',{...note,requiresRecord:true}],
 ['entries-upload-photo','Anexar foto','Envia uma imagem para a visita selecionada, se ela permitir edição. Confira a visita e a categoria da foto antes de enviar.','adjuntar foto|enviar foto',note],
 ['entries-remove-photo','Excluir foto','Remove a foto escolhida da visita após sua ação. Confira a imagem e o registro corretos antes de excluir.','eliminar foto|borrar foto',destructive]
]);
local('equipment',[
 ['equipment-search','Buscar máquina','Filtra os equipamentos do cliente pelo nome. Use quando a lista estiver grande.','buscar máquina|buscar equipo',{selectors:['input.equipment-search','label.equipment-search input']}],
 ['equipment-filters','Filtros da frota','Altera quais máquinas aparecem ou restringe o histórico pelo contrato; não modifica cadastros.','filtrar flota|filtrar equipamentos|ordenar equipamentos',note],
 ['equipment-add','Adicionar à frota','Cadastra uma máquina para o cliente selecionado. Confira se ela já existe e escolha a categoria.','agregar equipo|añadir equipo|cadastrar máquina'],
 ['equipment-history','Ver histórico da máquina','Mostra os atendimentos e peças da máquina escolhida. Use a linha do equipamento correto.','historial de la máquina|histórico do equipamento',{titles:['Ver histórico'],requiresRecord:true}],
 ['equipment-edit','Editar equipamento','Abre os detalhes da máquina escolhida para editar nome e categoria. Confira o equipamento antes de mudar.','editar máquina|editar equipo',{titles:['Editar'],requiresRecord:true}],
 ['equipment-save','Salvar equipamento','Grava nome e categoria da máquina em edição. Se apenas consultou o histórico, não precisa salvar.','guardar equipo'],
 ['equipment-undo','Desfazer alterações','Restaura os valores já salvos no formulário de equipamento, descartando a edição em tela.','deshacer cambios de equipo'],
 ['equipment-remove','Remover equipamento','Solicita a remoção da máquina escolhida. Revise os vínculos de atendimentos e peças antes de confirmar.','eliminar máquina|borrar equipo',{titles:['Eliminar'],requiresRecord:true,sensitive:true}],
 ['equipment-close','Fechar detalhes da máquina','Fecha o detalhe do equipamento e volta à lista da frota.','cerrar detalles de la máquina',{labels:['Fechar']}],
 ['equipment-entries','Abrir Lançamentos','Vai à tela de visitas para consultar os lançamentos relacionados ao cliente.','abrir lanzamientos desde equipos']
]);
local('parameters',[
 ['parameters-contract','Criar contrato','Cria um contrato para o cliente selecionado. Confira cliente, tipo e prazo de pagamento antes de enviar.','crear contrato|cadastrar contrato|nouveau contrat'],
 ['parameters-holidays','Registrar feriado','É o botão Registrar em Feriados (globais). Confira data, nome e abrangência; uma data já cadastrada pode ser atualizada.','registrar feriado|cadastrar feriado|agregar feriado'],
 ['parameters-rates','Tarifas por vigência','Mostra as tarifas do contrato e seus períodos de validade. Use para entender qual tarifa vale em cada data.','tarifas por vigencia|tarifas vigentes'],
 ['parameters-add-client','Cadastrar cliente','Cadastra o cliente. Confira nome e CNPJ quando informado; depois é possível criar o contrato.','crear cliente|agregar cliente|cadastrar cliente',{labels:['Criar cliente','Cadastrar cliente','Adicionar cliente']}],
 ['parameters-edit-client','Editar cliente','Abre a edição do cliente na linha escolhida. Confira quem é o cliente antes de alterar seus dados.','editar cliente',repeated()],
 ['parameters-save-client','Salvar cliente','Grava as alterações no cadastro do cliente em edição. Confira nome e CNPJ antes de salvar.','guardar cliente',{labels:['Salvar']}],
 ['parameters-delete-client','Excluir cliente','Solicita mover o cliente e seus vínculos afetados para a lixeira. Leia o aviso e confira os contratos antes de confirmar.','eliminar cliente|borrar cliente',destructive],
 ['parameters-edit-contract','Editar contrato','Abre o contrato da linha escolhida para revisão. Confira o tipo e as condições do contrato antes de editar.','editar contrato',repeated(['Editar contrato'])],
 ['parameters-trash-contract','Mover contrato para a lixeira','Retira o contrato do uso corrente, mantendo a possibilidade de restauração conforme as regras. Revise o contrato antes de confirmar.','mover contrato a la papelera',{labels:['Mover para a lixeira'],requiresRecord:true,sensitive:true}],
 ['parameters-new-rate','Nova vigência','Cria um período de tarifas para o contrato. Use quando os valores mudarem a partir de uma data; confira a data inicial e eventuais conflitos.','nueva vigencia|cadastrar nova vigência|nueva tarifa'],
 ['parameters-edit-rate','Editar vigência','Abre as condições da vigência escolhida. Confira o período correto antes de corrigir tarifas ou horários.','editar vigencia',repeated()],
 ['parameters-save-rate','Salvar vigência','Grava a vigência em edição. Confira o intervalo e os valores antes de salvar.','guardar vigencia'],
 ['parameters-delete-rate','Excluir vigência','Solicita remover o período escolhido de tarifas; confira se o registro é realmente o incorreto.','eliminar vigencia',destructive],
 ['parameters-edit-holiday','Editar feriado','Abre o feriado escolhido para alterar nome ou abrangência. Use a linha da data correta.','editar feriado',repeated()],
 ['parameters-save-holiday','Salvar feriado','Grava as alterações do feriado em edição. Confira a data e a abrangência.','guardar feriado'],
 ['parameters-delete-holiday','Excluir feriado','Solicita a remoção do feriado da data escolhida. Confira os lançamentos envolvidos antes de confirmar.','eliminar feriado',destructive]
]);
local('closing',[
 ['closing-pdf','Abrir PDF A4','Abre o PDF do fechamento selecionado. É preciso ter um fechamento para este mês; confira cliente, contrato e competência.','abrir pdf|descargar pdf del cierre|pdf del cierre|pdf a4'],
 ['closing-create','Criar rascunho','Prepara um rascunho quando ainda não existe fechamento para o mês. Use depois de conferir a competência.','crear borrador|crear un borrador'],
 ['closing-review','Enviar para conferência','Avança o rascunho para conferência. Revise as visitas, peças e o total antes de usar. O destaque não envia nada.','enviar a revisión|enviar para revision'],
 ['closing-bill','Marcar como faturado','Registra a etapa de faturamento após a conferência e os dados externos da fatura. Não use se a fatura ainda não foi emitida.','marcar como facturado|facturar cierre'],
 ['closing-whatsapp','Resumo para WhatsApp','Abre o WhatsApp com o resumo pronto para revisão. Use depois de conferir o destinatário e os valores. Não envia sozinho.','resumen whatsapp|enviar resumen por whatsapp'],
 ['closing-reopen','Reabrir','Solicita reabrir quando o estado permite. Use só para uma correção necessária e informe o motivo; não tente contornar um fechamento pago.','reabrir cierre',{labels:['Reabrir'],sensitive:true}],
 ['closing-save-invoice','Salvar fatura','Grava número, total e data da fatura externa. Confira a fatura emitida e a competência antes de salvar.','guardar factura|registrar factura'],
 ['closing-register-payment','Registrar pagamento','Registra no painel um pagamento já confirmado. Confira o crédito no extrato bancário, valor, referência e histórico para não duplicar. Um comprovante não confirma o crédito.','registrar pago|guardar pago',{labels:['Registrar pagamento'],sensitive:true}],
 ['closing-verify-payment','Verificar situação do pagamento','Relê o estado no servidor quando há resultado pendente ou incerto. Prefira verificar o histórico antes de reenviar ou registrar de novo.','verificar pago|actualizar historial de pago',{labels:['Verificar situação','Verificar situação do pagamento','Tentar verificar novamente','Tentar atualizar o histórico','Tentar carregar o pagamento novamente']}],
 ['closing-resend-payment','Reenviar o mesmo pagamento','Repete a mesma tentativa quando o painel oferece essa recuperação. Não crie outro pagamento enquanto o estado anterior não estiver confirmado.','reenviar el mismo pago',{labels:['Reenviar o mesmo pagamento'],sensitive:true}],
 ['closing-release-payment','Liberar novo registro','Só libera outro registro se a rotina de verificação confirmar que é apropriado. Confira o extrato e o histórico antes de usar.','liberar nuevo registro de pago',{labels:['Liberar novo registro'],sensitive:true}],
 ['closing-add-cnpj','Adicionar/Corrigir CNPJ do cliente','Abre o cadastro para corrigir o CNPJ exigido pelo registro. Confira o documento do cliente; não envie CNPJs no chat.','agregar cnpj|corregir cnpj',{labels:['Adicionar CNPJ do cliente','Corrigir CNPJ do cliente']}]
]);
local('history',[
 ['history-filters','Filtros do histórico','Selecionam cliente, contrato, período, modalidade e situação do pagamento sem mudar os registros. Use para localizar uma competência.','filtrar historial|filtrar histórico',note],
 ['history-clear','Limpar filtros','Restaura os filtros do histórico para voltar à lista geral. Não exclui dados.','limpiar filtros|quitar filtros'],
 ['history-client-filter','Remover filtro do cliente','Volta a mostrar os outros clientes, mantendo os demais filtros. Use quando terminar de consultar um cliente.','quitar filtro del cliente',{labels:['Remover filtro','Limpar filtro']}],
 ['history-open-month','Abrir mês','Abre o fechamento da linha escolhida. Confira o cliente e o mês na tabela para não abrir outro registro.','abrir mes del historial|abrir mês',repeated(['Abrir mês'])],
 ['history-pdf','PDF do histórico','Abre o PDF disponível na competência da linha escolhida. Use para consultar um fechamento anterior.','pdf del historial|descargar pdf anterior',repeated(['PDF A4','Abrir PDF','Abrir PDF A4'])],
 ['history-photos','Fotos no histórico','Permite consultar as fotos associadas quando disponíveis. Use a competência e o atendimento corretos.','fotos del historial',note]
]);
local('trash',[
 ['trash-restore','Restaurar','Devolve o item escolhido se não houver impedimento. Para contrato de cliente na lixeira, restaure primeiro o cliente.','restaurar cliente|restaurar contrato|recuperar de la papelera',repeated(['Restaurar'])],
 ['trash-purge-all','Esvaziar toda a lixeira','Apaga definitivamente os itens elegíveis. Só use com autorização e após conferir o que será perdido; esta orientação não recomenda esvaziá-la.','vaciar toda la papelera',destructive],
 ['trash-purge-clients','Esvaziar clientes','Remove em definitivo os clientes elegíveis na lixeira. Confira os itens e seus vínculos; não há restauração pela tela depois.','vaciar clientes de la papelera',destructive],
 ['trash-purge-contracts','Esvaziar contratos','Remove em definitivo os contratos elegíveis na lixeira. Revise a lista antes de qualquer confirmação.','vaciar contratos de la papelera',destructive],
 ['trash-audit','Carregar mais','Mostra mais eventos de auditoria da lixeira quando disponíveis. É apenas uma consulta.','cargar más auditoría|ver mais auditoria']
]);
local('account',[
 ['account-profile','Salvar dados','Grava o perfil da conta. Se houver troca de e-mail, siga a confirmação de senha indicada no formulário.','guardar perfil|salvar perfil|alterar e-mail'],
 ['account-password','Alterar senha','Troca a senha após validar a senha atual e os campos. Digite as senhas apenas no formulário, nunca no chat.','cambiar contraseña|trocar senha'],
 ['account-session','Encerrar sessão','Revoga a sessão escolhida. Identifique o dispositivo antes de agir; encerrar a atual também sai do painel.','cerrar otra sesión|revogar sessão',{requiresRecord:true,explainOnly:true}],
 ['account-mfa','Ativar verificação em duas etapas','Começa a configuração de autenticação adicional. Tenha o aplicativo autenticador e guarde os códigos de recuperação fora do chat.','activar dos factores|ativar mfa|activar 2fa'],
 ['account-mfa-confirm','Confirmar ativação','Valida o código do autenticador e conclui a configuração. Só confirme quando o aplicativo estiver pronto; não compartilhe o código.','confirmar activación de mfa',note],
 ['account-recovery','Gerar novos códigos de recuperação','Inicia a troca dos códigos de recuperação. Guarde os novos em local seguro e não cole nenhum código aqui.','generar códigos de recuperación'],
 ['account-copy-recovery','Copiar códigos','Copia os códigos para armazenamento privado. Não compartilhe os códigos na conversa.','copiar códigos de recuperación',note],
 ['account-mfa-disable','Desativar verificação','Remove a proteção adicional depois de verificar a senha. Use apenas se for necessário e confirme o impacto na segurança.','desactivar dos factores',{labels:['Desativar verificação'],sensitive:true}]
]);
local('support',[
 ['support-guide-pdf','Baixar guia em PDF','Baixa o guia oficial da Central Noturna. Use para revisar os fluxos fora da tela.','descargar manual|descargar guía pdf|manual en pdf'],
 ['support-config','Iniciar configuração','Inicia a configuração de DeepSeek para quem tem permissão. Prepare a chave e faça os testes no formulário, não no chat.','configurar deepseek|conectar deepseek'],
 ['support-key','Trocar chave','Substitui a chave do provedor pelo fluxo autorizado. Use em caso de rotação ou credencial inválida; nunca cole uma chave no chat.','cambiar clave deepseek|rotar chave'],
 ['support-ai-on','Ativar IA','Habilita a assistência depois que o provedor estiver configurado. Use quando a configuração estiver pronta.','activar ia|habilitar deepseek'],
 ['support-ai-off','Desativar IA','Desabilita a assistência. Não é necessário remover a credencial se a intenção for só pausar.','desactivar ia|pausar deepseek'],
 ['support-probe-text','Testar texto','Verifica a resposta de texto do modelo selecionado neste assistente. Faça o teste antes de salvar.','probar texto', {labels:['Testar texto','Testar texto novamente']}],
 ['support-probe-vision','Testar visão','Verifica se o modelo interpreta a imagem de teste do assistente. Não use fotos de clientes.','probar visión|testar imagem',{labels:['Testar visão','Testar visão novamente']}],
 ['support-config-save','Salvar configuração','Aplica a configuração depois de validar a chave, escolher o modelo e aprovar os testes do assistente.','guardar configuración deepseek'],
 ['support-mascot-toggle','Exibir mascote','Mostra ou oculta a mascote na sua sessão, se o suporte estiver disponível.','mostrar mascota|ocultar mascota|activar mascota',{selectors:['input[role="switch"]']}],
 ['support-name','Salvar nome','Salva o apelido escolhido para a mascote. Use depois de preencher o campo de nome.','guardar nombre de mascota|nombrar mascota']
]);
local('support',[
 ['support-validate-key','Validar e avançar','Valida a chave com o provedor mediante confirmação de senha da sua conta. Nunca envie a chave ou a senha no chat.','validar clave'],
 ['support-select-model','Modelo DeepSeek','Escolhe o modelo para testar. Trocar o modelo exige novos testes antes de salvar.','seleccionar modelo|elegir modelo',note],
 ['support-remove-key','Remover configuração','Remove a configuração do provedor após a confirmação autorizada; prefira desativar se quiser apenas pausar.','remover clave deepseek|eliminar configuración deepseek',destructive],
 ['support-contact','Contato do suporte','Abre o canal informado pelo suporte. Use se os avisos e verificações do painel não resolverem a dúvida.','contactar con soporte|falar com suporte',note]
]);
local('parameters',[
 ['parameters-save-contract','Salvar contrato','Grava o contrato em edição para o cliente selecionado. Confira as alterações e o prazo de pagamento.','guardar cambios del contrato',{labels:['Salvar contrato','Salvar alterações']}],
 ['parameters-search-client','Buscar cliente','Localiza clientes por nome ou CNPJ. Use a busca quando houver várias linhas; não cole documentos no chat.','buscar cliente|filtrar clientes',note],
 ['parameters-cancel-client','Cancelar edição de cliente','Descarta as alterações não salvas do cliente em edição. Use se escolheu o cliente errado.','cancelar edición de cliente',note],
 ['parameters-cancel-contract','Cancelar edição de contrato','Sai da edição do contrato sem salvar alterações. Confira o contrato selecionado antes de recomeçar.','cancelar edición de contrato',note],
 ['parameters-cancel-rate','Cancelar edição de vigência','Fecha o formulário da vigência em edição sem gravar as mudanças.','cancelar edición de vigencia',note],
 ['parameters-cancel-holiday','Cancelar edição de feriado','Fecha o formulário do feriado em edição sem gravar as mudanças.','cancelar edición de feriado',note]
]);
local('closing',[
 ['closing-confirm-bank','Confirmação de crédito','Marca no formulário que você confirmou o crédito no banco e revisou o histórico. Não substitui a conferência real; em caso de dúvida não avance.','confirmar crédito no banco|confirmar abono bancario',note],
 ['closing-confirm-pending','Confirmação de registro pendente','Confirma a condição indicada no formulário. Confira o histórico e só avance se estiver de acordo com o aviso real exibido.','confirmar pago pendiente',note]
]);
local('account',[
 ['account-regenerate-confirm','Gerar códigos','Conclui a renovação dos códigos de recuperação após a validação pedida pelo painel. Guarde os novos de forma privada.','confirmar generación de códigos',note]
]);
export const controlCatalog=Object.freeze(items);
export const guideOptions=module=>Object.hasOwn(panelLabels,module)?controlCatalog.filter(e=>e.module===module||e.module==='*'):[];
export const guideEntry=(module,id)=>guideOptions(module).find(e=>e.id===id);

const normalized=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const articles=/\b(a|o|os|as|um|uma|el|la|los|las|un|una)\b/g;
const withoutArticles=value=>value.replace(articles,' ').replace(/\s+/g,' ').trim();
const has=(text,term)=>Boolean(term)&&(' '+text+' ').includes(' '+term+' ');
const helpful=/\b(onde|donde|mostr[ae]|mu[eé]strame|se[nñ]al[a-z]*|apont[a-z]*|localiz[a-z]*|onde clica|donde pulso)\b/;
const explain=/\b(como|cu[aá]ndo|quando|para que|faz|serve|botao|boton|opcao|opcion|usar|uso|cual|qual|que hace|o que|que pasa)\b/;
const list=/\b(quais|cuales|que)\b.*\b(botoes|botones|controles|opcoes|opciones)\b.*\b(aqui|tela|pantalla|modulo|disponiveis|disponibles)\b/;

export function interpretControlQuestion(raw,module,lastId){
 const q=normalized(raw), compact=withoutArticles(q);
 if(!q)return null;
 if(list.test(q)||/^(o que posso fazer aqui|que puedo hacer aqui|que puedo hacer en esta pantalla|que opciones tengo|quais opcoes tenho)$/.test(q))return {kind:'list'};
 // Keep proofs, current blockers, totals and requests to perform an operation on the existing read-only path.
 if(/\b(por que nao|por que no|porque nao|porque no|que falta|cuanto|quanto|quais pendencias|diagnostic|saldo)\b/.test(q))return null;
 const wantsPlace=helpful.test(q);
 if(/^(o que faz este botao|que hace este boton|para que serve esse botao|para que sirve este boton)$/.test(q)){
   const entry=lastId&&guideEntry(module,lastId);
   return entry?{kind:'explain',entry}:{kind:'list'};
 }
 if(wantsPlace&&/^(onde fica|onde esta|donde queda|donde esta|mostre|muestrame|senalalo|onde|donde)$/.test(q)){
   const entry=lastId&&guideEntry(module,lastId);
   return entry?{kind:'locate',entry}:null;
 }
 if(!wantsPlace&&!explain.test(q))return null;
 if(/^(puedes|pode|faz|haz|executa|execute|clica|pulsa)\b/.test(q)&&!wantsPlace)return null;
 const candidates=controlCatalog.flatMap(entry=>{
   const exact=[entry.label,...entry.aliases].map(normalized);
   const scores=exact.filter(term=>has(q,term)||has(compact,withoutArticles(term))).map(term=>term.split(' ').length*5+term.length/100);
   return scores.length?[{entry,score:Math.max(...scores)}]:[];
 });
 if(!candidates.length)return null;
 candidates.sort((a,b)=>b.score-a.score);
 const best=candidates[0].score;
 const tied=candidates.filter(c=>c.score>=best-.14);
 const here=tied.filter(c=>c.entry.module===module||c.entry.module==='*');
 const winners=here.length?here:tied;
 if(winners.length!==1)return {kind:'clarify',labels:[...new Set(winners.map(({entry})=>entry.label))].slice(0,5)};
 return {kind:wantsPlace?'locate':'explain',entry:winners[0].entry};
}

export const operationalControl=Object.freeze({
 create_closing:'closing-create',review_draft:'closing-review',register_invoice:'closing-save-invoice',
 mark_billed:'closing-bill',link_equipment:'entries-link-machine',register_part:'entries-add-part'
});

export function controlReply(match,module,inspect){
 if(!match)return null;
 if(match.kind==='list'){
   const entries=guideOptions(module).filter(e=>!e.sensitive&&!e.explainOnly&&inspect(e.id).status==='ready');
   const local=entries.filter(e=>e.module===module), other=entries.filter(e=>e.module==='*'&&!e.global);
   const labels=[...local,...other].slice(0,10).map(e=>e.label);
   return {question:'Opções disponíveis nesta tela',answer:labels.length
     ?'Nesta tela, posso indicar: '+labels.join('; ')+'. Pergunte para que serve um desses controles ou onde ele fica.'
     :'Não encontrei um controle disponível para indicar nesta tela. Diga qual tarefa você quer fazer.'};
 }
 if(match.kind==='clarify')return {question:'Localizar um controle',reason:'clarify',answer:
    'Qual opção você quer dizer: '+match.labels.join(', ')+'? Diga o nome do botão ou a tela.'};
 const {entry}=match;
 const question=entry.label;
 if(entry.module!=='*'&&entry.module!==module)return {question,answer:entry.tip+' Ele fica em '+panelLabels[entry.module]+'. Abra esse módulo para eu conferir se a opção está disponível.'};
 if(entry.explainOnly)return {question,answer:entry.tip+(match.kind==='locate'?' Para evitar orientar uma ação ou registro errado, explico este controle sem marcá-lo.':'')};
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
