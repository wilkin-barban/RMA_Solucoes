const guides=Object.freeze({
  closing:[
    {id:'closing-pdf',label:'Abrir PDF A4',tip:'Abre o PDF do fechamento selecionado. É preciso ter um fechamento para este mês.'},
    {id:'closing-create',label:'Criar rascunho',tip:'Prepara um rascunho para o mês, quando ainda não existe fechamento.'},
    {id:'closing-review',label:'Enviar para conferência',tip:'Confira visitas e peças antes de usar esta opção. O destaque não envia nada.'}
  ],
  parameters:[
    {id:'parameters-contract',label:'Criar contrato',tip:'Cria um contrato para o cliente selecionado quando você enviar o formulário.'},
    {id:'parameters-holidays',label:'Registrar feriado',tip:'É o botão Registrar em Feriados (globais). Confira data, nome e abrangência antes de usar.'},
    {id:'parameters-rates',label:'Tarifas por vigência',tip:'Mostra as tarifas do contrato selecionado e os períodos em que valem.'}
  ],
  support:[{id:'support-guide-pdf',label:'Baixar guia em PDF',tip:'Baixa o guia oficial da Central Noturna.'}],
  entries:[
    {id:'entries-new',label:'Novo atendimento',tip:'Localiza o formulário de lançamento. Nada é registrado até você enviar o formulário.'}
  ]
});
export const guideOptions=module=>Object.hasOwn(guides,module)?guides[module]:[];
export function resolveGuideTarget(root,module,id,inViewport=false,mascot=null){
  if(!root||root.dataset.supportScreen!==module||!guideOptions(module).some(g=>g.id===id))return null;
  const nodes=root.querySelectorAll('[data-support-target="'+id+'"]');
  if(nodes.length!==1)return null;
  const node=nodes[0],doc=root.ownerDocument;
  if(node.disabled||node.matches(':disabled')||node.closest('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]')||!node.getClientRects().length)return null;
  const style=doc.defaultView.getComputedStyle(node);
  if(style.visibility!=='visible'||style.pointerEvents==='none'||style.opacity==='0')return null;
  if(inViewport){
    const {left,right,top,bottom}=node.getBoundingClientRect();
    const x=(left+right)/2,y=(top+bottom)/2;
    if(x<0||y<0||x>=doc.documentElement.clientWidth||y>=doc.documentElement.clientHeight)return null;
    const hit=mascot&&typeof doc.elementsFromPoint==='function'
      ?doc.elementsFromPoint(x,y).find(item=>!mascot.contains(item))
      :doc.elementFromPoint(x,y);
    if(!hit||(hit!==node&&!node.contains(hit)))return null;
  }
  return node;
}
const advice={
 session:'Sua sessão terminou. Entre novamente e volte ao módulo.',
 session_check:'A sessão não pôde ser confirmada. Use a opção de recuperação que o painel apresentar.',
 format:'Escolha uma foto JPEG ou PNG.',
 size:'Escolha uma foto de até 10 MB.',
 month_locked:'O mês está bloqueado. Confira a situação em Fechamento antes de tentar de novo.',
 service:'O servidor não conseguiu atender agora. Aguarde um pouco e tente novamente.',
 connection:'A conexão não foi concluída. Verifique a rede e tente novamente.',
 unconfirmed:'Não deu para confirmar a causa. Confira a mensagem do módulo; se persistir, fale com o suporte.'
};
const modules={entries:'Lançamentos',closing:'Fechamento',history:'Histórico'};
export const issueMessage=code=>Object.hasOwn(advice,code)?advice[code]:null;
export function issueCode(kind,error){
  if(error?.status===401)return 'session';
  const reason=error?.payload?.error;
  if(['session_unconfirmed','session_superseded','session_unreachable'].includes(reason))return 'session_check';
  if(kind==='photo'&&reason==='closing_closed')return 'month_locked';
  if(kind==='photo'&&error?.status===415)return 'format';
  if(kind==='photo'&&error?.status===413)return 'size';
  if(error?.status>=500&&error.status<=599)return 'service';
  if(error instanceof TypeError&&!error.status)return 'connection';
  return 'unconfirmed';
}
const supportDate=new Intl.DateTimeFormat('pt-BR',{
 timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
export function diagnosticReport(issue){
  if(!issue||!['pdf','photo'].includes(issue.kind)||!issueMessage(issue.code)||!Object.hasOwn(modules,issue.module)||!Number.isFinite(issue.at))return null;
  const stamp=new Date(issue.at);
  if(!Number.isFinite(stamp.getTime()))return null;
  return ['Suporte · Central Noturna','Módulo: '+modules[issue.module],'Data/hora: '+supportDate.format(stamp)+' (Brasília)','Código: '+(issue.kind+'-'+issue.code).replaceAll('_','-').toUpperCase()].join('\n');
}
export function createRadarGate(quietMs=45000){
  let last=-Infinity;
  const seen=new Set();
  return {offer(keys,now=Date.now()){
    if(!keys.length||now-last<quietMs||seen.size>=256||keys.every(key=>seen.has(key)))return false;
    for(const key of keys)seen.add(key);
    last=now;return true;
  }};
}
const radarLabels={
 review_sent:'Conferir fechamento enviado',
 rate_expiring:'Revisar vigência de tarifas',
 review_billed:'Conferir crédito no banco',
 complete_invoice:'Conferir registro da fatura externa',
 review_draft:'Revisar rascunho'
};
export const radarLabel=code=>Object.hasOwn(radarLabels,code)?radarLabels[code]:null;
export const radarKey=item=>JSON.stringify([item.code,item.contractId,item.month,item.until??'']);
