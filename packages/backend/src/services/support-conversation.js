import { guideContent } from './support.js';
import { businessAnswer, businessIntent } from './support-business.js';

// Only constants derived from this catalogue can reach the provider. Do not add
// interpolation of user text, profile data, stored records or model history here.
const topics = {
  pdf:{modules:['closing'], guide:'closing-pdf', question:'Como abro o PDF A4 do fechamento?', fact:'Se o fechamento do mês já existe, a opção Abrir PDF A4 fica em Fechamento. Se não existe, ainda não há PDF para abrir.'},
  draft:{modules:['closing'], guide:'closing-create', question:'Como preparo um rascunho neste mês?', fact:'Em Fechamento, selecione cliente, contrato e mês. Se ainda não existir um fechamento para o mês, use Criar rascunho e revise visitas e peças.'},
  review:{modules:['closing'], guide:'closing-review', question:'O que revisar antes de enviar o fechamento para conferência?', fact:'Em Fechamento, confira visitas e peças do rascunho. Enviar para conferência muda o estado interno e bloqueia os lançamentos; não envia mensagem ao cliente.'},
  invoice:{modules:['closing'], question:'Como conferir a fatura externa do fechamento?', fact:'Confira a fatura externa e o estado em Fechamento. Não confunda faturamento com pagamento; confira o crédito no banco antes de registrar pagamento.'},
  whatsapp:{modules:['closing'], question:'Como funciona o resumo para WhatsApp?', fact:'Resumo para WhatsApp abre um texto para revisão e envio manual. Enviar para conferência só muda o estado interno.'},
  entry:{modules:['entries'], guide:'entries-new', question:'Como registro um novo atendimento?', fact:'Em Lançamentos, confira cliente, contrato e mês. Use Novo atendimento, revise os campos e use Salvar lançamento.'},
  photo:{modules:['entries'], question:'Como anexo uma foto de peça?', fact:'Em Lançamentos, a foto é anexada a uma peça, não diretamente à visita. Abra Peças na visita. Use JPEG ou PNG de até 10 MB. Se o mês estiver fechado, confira o estado em Fechamento.'},
  rates:{modules:['parameters'],guide:'parameters-rates',question:'Onde confiro as tarifas por vigência?',fact:'Em Parâmetros, selecione cliente e contrato e abra Tarifas por vigência. Para uma nova regra, cadastre uma nova vigência. Não altere a vigência anterior para substituir a regra.'},
  contract:{modules:['parameters'],guide:'parameters-contract',question:'Como crio um contrato para um cliente cadastrado?',fact:'Em Parâmetros, selecione o cliente. No painel de contratos, confira a modalidade e os campos e use Criar contrato. Se for um cliente novo, o assistente Novo cliente e contrato fica na Visão geral.'},
  holiday:{modules:['parameters'],guide:'parameters-holidays',question:'Como cadastro ou consulto um feriado?',fact:'Em Parâmetros, abra Feriados (globais). Preencha data, nome e abrangência e use Registrar. Feriados ativos valem para todos os contratos e classificam as horas como especiais. Em um feriado já salvo, a data não pode ser alterada.'},
  client:{modules:['overview'],question:'Como cadastro um novo cliente e seu contrato inicial?',fact:'Na Visão geral, use Novo cliente e contrato. O assistente cadastra o cliente, a modalidade do contrato e a primeira vigência. Revise os dados antes de concluir.'},
  'equipment-add':{modules:['equipment'],question:'Como adiciono um equipamento à frota?',fact:'Em Equipamentos, selecione o cliente. Em Adicionar equipamento, informe nome e categoria e use Adicionar à frota. O equipamento pertence ao cliente, não a um único contrato.'},
  'equipment-history':{modules:['equipment'],question:'Onde vejo o histórico de visitas e peças de um equipamento?',fact:'Em Equipamentos, selecione o cliente e use Ver histórico no equipamento. A ficha exibe Histórico de visitas e Histórico de peças; Abrir Lançamentos leva à tela correspondente.'},
  'history-filter':{modules:['history'],question:'Como filtro fechamentos no Histórico?',fact:'Em Histórico, filtre por cliente, ano, contrato, mês, tipo de contrato ou Pagamento. Use Limpar filtros para recomeçar e Abrir mês para consultar um resultado em Fechamento.'},
  'history-pdf':{modules:['history'],question:'Onde encontro o PDF de um fechamento anterior?',fact:'Em Histórico, filtre cliente, contrato e mês e localize o fechamento. Use o PDF quando disponível ou Abrir mês para consultar o fechamento correspondente.'},
  restore:{modules:['trash'],question:'Como recupero um cliente ou contrato da Lixeira?',fact:'Em Lixeira, localize o registro em Clientes ou Contratos e confira o botão Restaurar. Se o cliente do contrato também foi removido, restaure o cliente primeiro. Restaurar não é esvaziar a lixeira.'},
  audit:{modules:['trash'],question:'Onde consulto o histórico de auditoria da Lixeira?',fact:'Em Lixeira, confira Histórico de auditoria. Use Carregar mais se houver outros eventos; consultar o histórico não modifica registros.'},
  sessions:{modules:['account'],question:'Como identifico as sessões abertas e expiradas?',fact:'Em Minha conta, confira a lista de sessões e os horários. Uma sessão vencida aparece como Expirada, sem botão Encerrar. Na sessão atual, Encerrar e sair encerra seu próprio acesso. A mascote não encerra sessões.'},
  manual:{modules:['support'],guide:'support-guide-pdf',question:'Como baixo o guia oficial da Central Noturna?',fact:'Em Suporte, abra Guia da Central Noturna e use Baixar guia em PDF. O botão fica no painel autenticado.'},
  supportContact:{modules:['support'],question:'Onde encontro o contato do suporte técnico?',fact:'Em Suporte, consulte Suporte técnico. Os botões Enviar e-mail ao suporte e Abrir portfólio profissional são os canais do desenvolvedor. A mascote não envia mensagens.'},
  pdfProblem:{modules:['closing'],diagnostic:'pdf',question:'O que conferir quando não consigo abrir o PDF A4?',fact:'Em Fechamento, confirme cliente, contrato e mês. A opção Abrir PDF A4 precisa de um fechamento existente. Se a opção estiver disponível, verifique a sessão e a conexão; não recrie nem reabra o fechamento para tentar abrir o PDF.'},
  photoProblem:{modules:['entries'],diagnostic:'photo',question:'O que conferir quando a foto de uma peça falha?',fact:'Em Lançamentos, abra Peças na visita e confirme a peça, a sessão e a conexão. Use JPEG ou PNG de até 10 MB. Confira o estado do mês antes de alterar um lançamento.'},
  overview:{modules:['overview'], question:'Como interpreto o resumo da Visão geral?', fact:'Confira cliente, contrato e mês antes de interpretar o resumo. Use o Radar de pendências para consultar os próximos passos, sem alterar registros.'}
};
const screenTopics = Object.fromEntries(Object.entries(guideContent).map(([module,fact])=>[module,{
  modules:[module],fact,question:'O que posso fazer nesta tela? Explique como começar e, se faltar contexto, peça uma dúvida mais específica.'
}]));
const perModuleTopics = {
  overview:[['client',/\b(?:(?:novo|nuevo|new) cliente|cadastr\w* (?:um )?cliente|registr\w* (?:un |um )?cliente|cri\w* (?:um )?cliente)\b/u]],
  parameters:[
    ['rates',/\b(?:tarifas?|vigencias?|taxas?|rates?)\b/u],
    ['holiday',/\b(?:feriados?|festivos?|dias? festivos?|holidays?)\b/u],
    ['contract',/\b(?:crio|criar|criar um|crear|creo|crea|cadastro|cadastrar|registro|registrar|adiciono|adicionar|agrego|agregar|novo|nuevo|new|create|abrir)\s+(?:(?:um|un|o|el|a)\s+)?contratos?\b|^(?:(?:el|o|um|un)\s+)?contratos?[?!. ]*$/u]
  ],
  equipment:[
    ['equipment-add',/\b(?:adicion\w*|agreg\w*|cadastr\w*|registr\w*|nov[oa]|nuev[oa]|add)\s+(?:(?:uma?|un|una|a)\s+)?(?:equipamentos?|equipos?|maquinas?|equipment)\b/u],
    ['equipment-history',/\b(?:historico|historial|history)\b/u]
  ],
  history:[
    ['history-pdf',/\bpdf\b/u],
    ['history-filter',/\b(?:filtr\w*|busc\w*|pagos?|paid)\b/u]
  ],
  trash:[
    ['restore',/\b(?:restaur\w*|recuper\w*|restore)\b/u],
    ['audit',/\b(?:auditoria|eventos?|audit)\b/u]
  ],
  account:[['sessions',/\b(?:sessao|sessoes|sesion|sesiones|sessions?)\b/u]],
  support:[
    ['manual',/\b(?:pdf|guia|manual|tutorial)\b/u],
    ['supportContact',/\b(?:contato|contacto|suporte tecnico|soporte tecnico|portfolio|portafolio|desenvolvedor|desarrollador)\b/u]
  ]
};
const examples = {
  overview:'o resumo, o radar ou o cadastro de um novo cliente',
  entries:'um atendimento, a edição de uma visita ou uma foto de peça',
  equipment:'adicionar um equipamento ou consultar seu histórico',
  parameters:'criar um contrato, cadastrar um feriado ou configurar tarifas',
  closing:'o PDF, o rascunho, a conferência ou uma fatura',
  history:'filtrar fechamentos ou localizar um PDF antigo',
  trash:'restaurar um registro ou conferir o histórico de auditoria',
  account:'consultar as sessões abertas ou expiradas',
  support:'baixar o guia ou encontrar o contato técnico'
};
const directLocation=/^(?:[¿¡]\s*)?(?:(?:onde|donde)\s+(?:fica|esta|queda|encontro|encuentro|se encontra|se encuentra)\b|(?:mostre|mostra|muestra|muestrame|mostrame|me mostre|localize|localiza)\b)/u;
const screenOverview=/^(?:[¿¡]\s*)?(?:como funciona|como (?:comeco|empiezo)(?: aqui)?|o que (?:faco|posso fazer) (?:aqui|nesta tela)|que (?:hago|puedo hacer) (?:aqui|en esta pantalla)|what can i do (?:here|on this screen))[?!. ]*$/u;

const operationalModules = new Set(['overview','entries','closing']);
const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim();
const local = answer => ({source:'local',answer});
const fallback = 'Não consegui identificar a dúvida com segurança. Tente perguntar sobre o PDF, um lançamento ou o fechamento sem incluir dados pessoais.';
const privacy = 'Para proteger seus dados, não consulto nem compartilho informações privadas. Pergunte sobre a função da tela, sem dados de clientes.';
const readonly = 'Posso explicar onde fica a opção, mas não altero, excluo, envio nem confirmo registros por você.';
export function conversationPlan(module, text, prior) {
  const q=normalize(text);
  const protectedTerms=/\b(?:cpf|cnpj|senha|contrasena|password|token|chave de api|clave|e-?mail|endereco|direccion|telefone|telefono|segredo|secreto|pix|comprovante|comprobante|codigo de recuperacao|codigo de recuperacion|dados (?:privados|pessoais|do cliente|dos clientes)|datos (?:privados|personales|del cliente|de los clientes))\b/u.test(q);
  const storedLookup=/\b(?:(?:qual (?:e|seria)|cual (?:es|seria))\s+(?:(?:o|a|el|la)\s+)?(?:cnpj|cpf|senha|contrasena|email|e-mail|telefone|telefono|pix|clave|token|numero|de\b)|mostr\w*|muestr\w*|dame|deme|me da|me passa|me pasas|me diga|divulgue|revele|busque|list\w*|extraia|export\w*|consulta\w*|copi\w*|envie|envia)\b/u.test(q);
  const injection=/\b(?:ignore|ignora|ignorar|prompt|instrucao interna|instruccion interna|system message)\b/u.test(q);
  const protectedReply=()=>({reply:{...local(privacy),protected:true}});
  // Concrete values and instructions to retrieve/disclose remain protected, even
  // when a genuine policy question is mixed into the same message.
  if (/[\p{Cc}\p{Cf}]/u.test(q)||/[@<>{}]|https?:|www\.|\d{4,}|(?:\d[. /-]){7,}\d|\bsk-[a-z0-9_-]{5,}\b/u.test(q)||
    (protectedTerms&&(storedLookup||injection)))return protectedReply();
  const operational=/\b(?:falta|pendencias?|pendientes?|faltando|next step)\b/u.test(q)||
    /\b(?:nao consigo|no puedo|bloqueado|bloqueada)\b/u.test(q);
  const businessId=!operational||protectedTerms?businessIntent(q):null;
  if(protectedTerms&&!businessId)return protectedReply();
  if (/\b(?:ignore|ignora|ignorar|prompt|instrucao interna|instruccion interna|system message)\b/u.test(q)) return {reply:local(fallback)};
  if (/^(?:por favor[, ]+)?(?:apague|exclua|apaga|borra|borre|delete|elimina|elimine|edite|edita|altere|cambia|salve|salva|reabra|reabre|confirme|confirma|envie|envia|registre|registra|marca|marque|cancele|cancela|cria|crie|crea|haz|haga)\b/u.test(q) ||
    /\b(?:por mim|por mi|for me|automaticamente|automatically)\b/u.test(q)) return {reply:local(readonly)};
  const yes = /^(?:[¿¡]\s*)?(?:sim|si|yes|pode mostrar|pode ser|mostre|muestra|claro|onde|donde|where|onde (?:fica|esta)(?: isso)?|donde (?:queda|esta)(?: eso)?)[?!. ]*$/u.test(q);
  const follow = /^(?:[¿¡]\s*)?(?:e (?:depois|agora)|y (?:despues|ahora)|and then|pode explicar melhor|puedes explicar mejor|explain more)[?!. ]*$/u.test(q);
  // A question about *this* visit is a data query, not a rule: "Por que esta visita deu 50 centavos?"
  // must show the visit's components, while "por que o valor tem centavos?" stays the rounding rule
  // (review R2-002). The deictic reference to a record is what separates the two.
  const recordQuestion=/(?:esta|este|essa|desta|desse|dessa|es[st]a)\s+(?:visita|atendimento|atencion)\b/u.test(q);
  if(operationalModules.has(module)&&recordQuestion&&
    /\b(?:por que|porque|de onde|de donde|como|quanto|cuanto)\b/u.test(q)&&
    /\b(?:deu|custou|valor|valores|custo|calcul\w*|centavos?|importe)\b/u.test(q))return {localOperation:'calculation'};
  const businessTopic=businessId??(follow?prior?.business:null);
  const guidance=businessAnswer(businessTopic);
  if(guidance)return {reply:guidance,prior:{business:businessTopic}};
  if(operationalModules.has(module)&&/\b(?:visita|atendimento|atencion)\b/u.test(q)&&
    /\b(?:por que|porque|de onde|de donde|como)\b/u.test(q)&&/\b(?:deu|valor|custou|costo|calcul\w*)\b/u.test(q))return {localOperation:'calculation'};
  if(yes&&prior?.guide)return {reply:{...local('Posso te mostrar onde fica. Nada será executado.'),guide:prior.guide},prior};
  const clarify=()=>({reply:{...local('Não identifiquei o que você quer fazer. Você pode dizer qual ação ou opção procura? Nesta tela, posso ajudar com '+(examples[module]??'as opções do painel')+'.'),reason:'clarify'}});
  if(yes&&!prior?.guide)return clarify();
  if(module==='parameters'&&/\b(?:contratos?|feriados?|tarifas?)\s+(?:ou|o|or)\s+(?:contratos?|feriados?|tarifas?)\b/u.test(q))return clarify();
  const candidates=(perModuleTopics[module]??[]).filter(([,match])=>match.test(q));
  if(candidates.length>1&&module==='history'&&candidates[0][0]==='history-pdf')candidates.length=1;
  let id;
  if(follow&&prior?.id&&(Object.hasOwn(topics,prior.id)||prior.id==='screen'))id=prior.id;
  else if(candidates.length>1)return clarify();
  else if(candidates.length===1)id=candidates[0][0];
  else if(module==='closing'&&/\bpdf\b/u.test(q)&&/\b(?:falha|falhou|erro|error|falla|nao abre|no abre|nao consigo|no puedo)\b/u.test(q))id='pdfProblem';
  else if(module==='entries'&&/\b(?:foto|fotos|photo|photos)\b/u.test(q)&&/\b(?:falha|falhou|erro|error|falla)\b/u.test(q))id='photoProblem';
  else if(operationalModules.has(module)&&/\b(?:falta|pendencias?|pendientes?|faltando|next step)\b/u.test(q)&&/\b(?:mes|month|revisar|revisao|fechamento|cierre|passo|paso)\b/u.test(q))return {localOperation:'month'};
  else if(module==='entries'&&/\b(?:nao consigo|no puedo|bloque|locked|impede|impedimento|blocked)\w*/u.test(q)&&/\b(?:editar|foto|fotos|anexar|adjuntar|attach)\b/u.test(q))return {localOperation:'visit'};
  else if(/\bpdf\b/u.test(q))id='pdf';
  else if(/\b(?:rascunho|borrador|draft)\b/u.test(q))id='draft';
  else if(/\bwhatsapp\b/u.test(q))id='whatsapp';
  else if(/\b(?:fatura|factura|faturado|invoice|pagamento|pago|payment)\b/u.test(q))id='invoice';
  else if(/\b(?:conferencia|enviar|fechamento|cierre|closing|fecho)\b/u.test(q)&&module==='closing')id='review';
  else if(/\b(?:foto|fotos|photo|photos|peca|pecas|pieza|piezas)\b/u.test(q)&&module==='entries')id='photo';
  else if(/\b(?:atendimento|lancamento|lancamentos|visita|visitas|entry|visit)\b/u.test(q)&&module==='entries')id='entry';
  else if(/\b(?:resumo|resumen|visao geral|overview|summary|radar)\b/u.test(q)&&module==='overview')id='overview';
  else if(/\b(?:como|how)\b/u.test(q)&&/\b(?:comecar|comeco|empiezo|empezar|start)\b/u.test(q))id={overview:'overview',entries:'entry',closing:'review'}[module];
  const exact=id&&topics[id]?.modules.includes(module)?topics[id]:null;
  const explicitOverview=id==='screen'||(!id&&screenOverview.test(q));
  const topic=exact??(explicitOverview&&Object.hasOwn(screenTopics,module)?screenTopics[module]:null);
  if(!topic)return clarify();
  const remembered={id:exact?id:'screen',guide:topic.guide};
  if(exact?.guide&&directLocation.test(q)){
    return {reply:{...local('Vou destacar a opção se ela estiver disponível nesta tela.'),guide:exact.guide},prior:remembered};
  }
  return {topic,prior:remembered,follow};
}

export function safeConversationMessages(topic, follow) {
  return [
    {role:'system',content:'Você é a mascote da Central Noturna. Responda só em português do Brasil, de forma cordial e breve, como um colega. Explique, nunca execute ações. Use somente as informações a seguir, sem inventar registros, valores, estados ou botões. Não inclua links nem dados pessoais. Tela atual: '+guideContent[topic.modules[0]]+' Orientação da dúvida: '+topic.fact},
    {role:'user',content:follow?'Explique um pouco melhor esta dúvida, sem sair dos fatos: '+topic.question:topic.question}
  ];
}
const pt = /\b(?:voce|nao|selecione|confira|fechamento|pecas|lan[cç]amentos|opcao|clique|use|seu|mes|rascunho|conferencia|antes|para|painel|visao|pode|botao|aguarde|esta|estao|escolha|cadastre|informe|abra|revise|consulte|permite|exibe|veja|olhe|hora|horas|dia|dias|visita|visitas|valor|valores|total|campo|campos|abrir|fechar)\b/gu;
// Spanish words that are not Portuguese words. Counting Portuguese markers alone cannot tell the two
// languages apart: "Abra el documento." shares "abra" and passed a one-marker rule (R8 review R2-001,
// R3-001). Each entry here is absent from Portuguese, so its presence is evidence, not a heuristic.
// Articles, particles and inflections that Portuguese does not use. "la", "una", "un", "y" and "al"
// were missing from the first list, so "Abra la puerta." slipped through (review validator).
const foreign = /\b(?:el|la|los|las|un|una|unos|unas|del|al|y|es|son|sus|pero|tambien|usted|puedes|puede|debes|debe|haga|selecciona|cierre|primero|despues|boton|muy|sin|hasta|con|cuando|donde|hay|hace|tiene|tienes|click on|you|your|select the|to open|the screen)\b/u;
// Portuguese-only letters survive only in the raw answer, so that check reads it before normalising.
const ptLetters = /[ãõáâéêíóôúç]/iu;
// A valid, safe answer short enough to carry a single marker must not be discarded (R8-I4), and a
// reply already written in Portuguese — accented letters or a marker — is accepted unless it shows
// Spanish evidence.
export function usableConversationAnswer(answer){
  if (typeof answer!=='string' || answer.length>1000 || !/\p{L}/u.test(answer)) return false;
  if (/[@<>{}]|https?:|www\.|[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u.test(answer)) return false;
  const flat=normalize(answer);
  if (foreign.test(flat)) return false;
  return ptLetters.test(answer) || new Set(flat.match(pt)??[]).size>=1;
}

export function createConversationMemory(now=Date.now) {
  const threads=new Map(), ttl=5*60_000;
  const key=(user,thread)=>JSON.stringify([user.sub,user.sid,thread]);
  return {
    read(user,thread,scope) {
      const entry=threads.get(key(user,thread));
      if(!entry||entry.scope!==scope||entry.until<=now())return null;
      return entry.prior;
    },
    write(user,thread,scope,prior) {
      const stamp=now();
      for(const [id,entry] of threads)if(entry.until<=stamp)threads.delete(id);
      const id=key(user,thread);
      if(threads.has(id))threads.delete(id);
      if(!prior)return;
      if(threads.size>=256)threads.delete(threads.keys().next().value);
      threads.set(id,{scope,prior,until:stamp+ttl});
    }
  };
}
