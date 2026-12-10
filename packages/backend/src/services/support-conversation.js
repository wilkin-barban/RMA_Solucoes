import { guideContent } from './support.js';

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
  pdfProblem:{modules:['closing'],diagnostic:'pdf',question:'O que conferir quando não consigo abrir o PDF A4?',fact:'Em Fechamento, confirme cliente, contrato e mês. A opção Abrir PDF A4 precisa de um fechamento existente. Se a opção estiver disponível, verifique a sessão e a conexão; não recrie nem reabra o fechamento para tentar abrir o PDF.'},
  photoProblem:{modules:['entries'],diagnostic:'photo',question:'O que conferir quando a foto de uma peça falha?',fact:'Em Lançamentos, abra Peças na visita e confirme a peça, a sessão e a conexão. Use JPEG ou PNG de até 10 MB. Confira o estado do mês antes de alterar um lançamento.'},
  overview:{modules:['overview'], question:'Como interpreto o resumo da Visão geral?', fact:'Confira cliente, contrato e mês antes de interpretar o resumo. Use o Radar de pendências para consultar os próximos passos, sem alterar registros.'}
};
const screenTopics = Object.fromEntries(Object.entries(guideContent).map(([module,fact])=>[module,{
  modules:[module],fact,question:'O que posso fazer nesta tela? Explique como começar e, se faltar contexto, peça uma dúvida mais específica.'
}]));
const operationalModules = new Set(['overview','entries','closing']);
const normalize = value => value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim();
const local = answer => ({source:'local',answer});
const fallback = 'Não consegui identificar a dúvida com segurança. Tente perguntar sobre o PDF, um lançamento ou o fechamento sem incluir dados pessoais.';
const privacy = 'Para proteger seus dados, não consulto nem compartilho informações privadas. Pergunte sobre a função da tela, sem dados de clientes.';
const readonly = 'Posso explicar onde fica a opção, mas não altero, excluo, envio nem confirmo registros por você.';
export function conversationPlan(module, text, prior) {
  const q=normalize(text);
  if (/[\p{Cc}\p{Cf}]/u.test(q) || /[@<>{}]|https?:|www\.|\b\d{4,}\b|\b(?:cpf|cnpj|senha|contrasena|password|token|chave de api|clave|e-?mail|endereco|direccion|telefone|telefono|segredo|secreto|pix|comprovante|comprobante|dados (?:privados|pessoais)|datos (?:privados|personales))\b/u.test(q)) return {reply:{...local(privacy),protected:true}};
  if (/\b(?:ignore|ignora|ignorar|prompt|instrucao interna|instruccion interna|system message)\b/u.test(q)) return {reply:local(fallback)};
  if (/^(?:por favor[, ]+)?(?:apague|exclua|apaga|borra|borre|delete|elimina|elimine|edite|edita|altere|cambia|salve|salva|reabra|reabre|confirme|confirma|envie|envia|registre|registra|marca|marque|cancele|cancela|cria|crie|crea|haz|haga)\b/u.test(q) ||
    /\b(?:por mim|por mi|for me|automaticamente|automatically)\b/u.test(q)) return {reply:local(readonly)};
  const yes = /^(?:[¿¡]\s*)?(?:sim|si|yes|pode mostrar|pode ser|mostre|muestra|claro|onde|donde|where|onde (?:fica|esta)(?: isso)?|donde (?:queda|esta)(?: eso)?)[?!. ]*$/u.test(q);
  const follow = /^(?:[¿¡]\s*)?(?:e (?:depois|agora)|y (?:despues|ahora)|and then|pode explicar melhor|puedes explicar mejor|explain more)[?!. ]*$/u.test(q);
  if(yes&&prior?.guide)return {reply:{...local('Posso te mostrar onde fica. Nada será executado.'),guide:prior.guide},prior};
  if(yes&&!prior?.guide)return {reply:local('Qual opção você quer localizar? Diga o nome da opção sem incluir dados do cliente.')};
  let id;
  if(follow&&prior?.id&&(Object.hasOwn(topics,prior.id)||prior.id==='screen'))id=prior.id;
  else if(module==='parameters'&&/\b(?:tarifa|tarifas|vigencia|vigencias|taxa|rates)\b/u.test(q))id='rates';
  else if(module==='closing'&&/\bpdf\b/u.test(q)&&/\b(?:falha|falhou|erro|error|falla|nao abre|no abre|nao consigo|no puedo)\b/u.test(q))id='pdfProblem';
  else if(module==='entries'&&/\b(?:foto|fotos|photo|photos)\b/u.test(q)&&/\b(?:falha|falhou|erro|error|falla)\b/u.test(q))id='photoProblem';
  else if(operationalModules.has(module)&&/\b(?:falta|pendencia|pendiente|faltando|next step)\b/u.test(q)&&/\b(?:mes|month|revisar|revisao|fechamento|cierre|passo|paso)\b/u.test(q))return {localOperation:'month'};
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
  const topic=exact??(Object.hasOwn(screenTopics,module)?screenTopics[module]:null);
  if(!topic)return {reply:local(fallback)};
  return {topic, prior:{id:exact?id:'screen',guide:topic.guide}, follow};
}

export function safeConversationMessages(topic, follow) {
  return [
    {role:'system',content:'Você é a mascote da Central Noturna. Responda só em português do Brasil, de forma cordial e breve, como um colega. Explique, nunca execute ações. Use somente as informações a seguir, sem inventar registros, valores, estados ou botões. Não inclua links nem dados pessoais. Tela atual: '+guideContent[topic.modules[0]]+' Orientação da dúvida: '+topic.fact},
    {role:'user',content:follow?'Explique um pouco melhor esta dúvida, sem sair dos fatos: '+topic.question:topic.question}
  ];
}
const pt = /\b(?:voce|nao|selecione|confira|fechamento|pecas|lan[cç]amentos|opcao|clique|use|seu|mes|rascunho|conferencia|antes|para|painel|visao|pode|botao|aguarde|esta|estao|escolha)\b/gu;
export function usableConversationAnswer(answer){
  return typeof answer==='string' && answer.length<=1000 && !/[@<>{}]|https?:|www\.|[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/u.test(answer) &&
    !/\b(?:puedes|puede|usted|debes|debe|haga|selecciona|cierre|primero|despues|boton|click on|you|your|select the|to open|the screen)\b/u.test(normalize(answer)) &&
    new Set(normalize(answer).match(pt)??[]).size>=2;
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
