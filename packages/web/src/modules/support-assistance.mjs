import {guideEntry,guideOptions} from './support-controls.mjs';
export {guideOptions};

const actions='button, a.btn, summary, select, input, [role="button"]';
const metadata=(node,name)=>node.getAttribute?.(name)?.trim()??'';
const staticLabel=value=>value?.replace(/\s+/g,' ').trim()??'';
function rendered(node,doc){
  if(node.closest('[hidden],[inert],[aria-hidden="true"],[aria-modal="true"]')||!node.getClientRects().length)return false;
  const style=doc.defaultView.getComputedStyle(node);
  return style.visibility==='visible'&&style.opacity!=='0';
}
// A control that appears after a fetch must still be found; 1,6 s was shorter than a real month load.
export const GUIDE_APPEAR_WINDOW_MS=4000;
/** A modal blocks the guide only while it is really on screen: a hidden `aria-modal` node is not a
 *  dialog and used to abort the highlight from another part of the tree (R8-P5). */
export function modalOpen(doc){
  const nodes=doc?.querySelectorAll?.('[aria-modal="true"]')??[];
  const view=doc?.defaultView;
  // Two different CSS facts, handled differently:
  // - `opacity` is not inherited in the computed value, so a transparent ancestor leaves the modal at
  //   opacity 1 and the ancestors must be walked (review R3-001);
  // - `visibility` IS inherited but a descendant may override it with `visibility: visible`, so only the
  //   modal's own computed value is authoritative — walking ancestors would hide a modal that CSS keeps
  //   visible (review R3-001, second round);
  // - `display: none` on an ancestor already leaves the node without rectangles, checked above.
  const hiddenByStyle=node=>{
    if(!view?.getComputedStyle)return false;
    const own=view.getComputedStyle(node);
    if(own.visibility==='hidden'||Number(own.opacity)===0)return true;
    for(let current=node.parentElement;current;current=current.parentElement){
      if(Number(view.getComputedStyle(current).opacity)===0)return true;
    }
    return false;
  };
  return [...nodes].some(node=>{
    if((node.getClientRects?.().length??0)===0||node.closest?.('[hidden],[inert]'))return false;
    return !hiddenByStyle(node);
  });
}
// Tutorial mode (allowFirst/allowDisabled): a guided step must still point at the
// first visible row control and at a disabled control (explaining it is the point);
// the chat guide keeps the strict unique+enabled rule so it never highlights the
// wrong record or a dead action.
export function inspectGuideTarget(root,module,id,options={}){
 const entry=guideEntry(module,id);
 if(!root||root.dataset.supportScreen!==module||!entry||entry.explainOnly)return {status:'missing'};
 // R8-H04: chat command-menu anchors live outside <main>; searching only main made
 // them permanently "not ready". Mascot/command anchors resolve against the app root.
 const inChat=/^(?:mascot-|support-command-)/.test(entry.id);
 const scope=entry.global||inChat?root.closest('[data-support-app]')??root.ownerDocument?.body:root;
 if(!scope)return {status:'missing'};
 const bound=[...scope.querySelectorAll('[data-support-target="'+entry.id+'"]')];
 const hasMetadata=entry.labels?.length||entry.titles?.length||entry.ids?.length||entry.selectors?.length;
 const candidates=bound.length||!hasMetadata?bound:[...scope.querySelectorAll(actions)].filter(node=>{
   // Compare to reviewed labels locally; never return a DOM label, value or record.
   const names=[metadata(node,'aria-label'),node.matches('input, select')?'':staticLabel(node.textContent)];
   return entry.labels?.some(label=>names.includes(label))||entry.titles?.includes(metadata(node,'title'))||
     entry.ids?.includes(node.id)||entry.selectors?.some(selector=>node.matches(selector));
 });
 const doc=root.ownerDocument??scope.ownerDocument??candidates[0]?.ownerDocument;
 let visible=candidates.filter(node=>rendered(node,doc));
 if(visible.length>1&&entry.requiresRecord&&!entry.sensitive){
   const selected=visible.filter(node=>node.closest('[data-support-active-row="true"]'));
   if(selected.length===1)visible=selected;
 }
 if(visible.length>1&&options.allowFirst)visible=[visible[0]];
 if(visible.length!==1)return {status:visible.length?'ambiguous':'missing'};
 const node=visible[0],style=doc.defaultView.getComputedStyle(node);
 if(!options.allowDisabled&&(node.disabled||node.matches(':disabled')||node.closest('[aria-disabled="true"]')||style.pointerEvents==='none'))return {status:'disabled'};
 return {status:'ready',node};
}
export function resolveGuideTarget(root,module,id,inViewport=false,mascot=null,options={}){
 const result=inspectGuideTarget(root,module,id,options);
 if(result.status!=='ready')return null;
 const node=result.node,doc=root.ownerDocument??node.ownerDocument;
 if(inViewport){
    const {left,right,top,bottom}=node.getBoundingClientRect();
    const x=(left+right)/2,y=(top+bottom)/2;
    if(x<0||y<0||x>=doc.documentElement.clientWidth||y>=doc.documentElement.clientHeight)return null;
    const overlay=item=>mascot?.contains(item)||item.closest?.('.support-tutorial,.support-guide-status,.rma-mascot');
    const hit=typeof doc.elementsFromPoint==='function'
      ?doc.elementsFromPoint(x,y).find(item=>!overlay(item))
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
export function createRadarGate(quietMs=600000){
  let last=-Infinity;
  const seen=new Set();
  // Only what is new is offered (auditoria final 17/12): one new pending item
  // used to reopen the whole radar, duplicates included, every 45 seconds.
  const offerNew=(keys,now=Date.now())=>{
    const fresh=[...new Set(keys)].filter(key=>!seen.has(key));
    if(!fresh.length||now-last<quietMs||seen.size>=256)return null;
    for(const key of fresh)seen.add(key);
    last=now;return fresh;
  };
  // Arriving at Visão geral by menu navigation is a deliberate look at the
  // panel, so the whole current radar is offered again (auditoria post-#52,
  // H2): without this, pendencies already offered once in the session only
  // resurfaced after a full page reload recreated the gate. The keys still
  // count as seen, so the periodic in-place offer keeps its new-only rule.
  const offerAll=(keys,now=Date.now())=>{
    const all=[...new Set(keys)];
    if(!all.length)return null;
    for(const key of all)seen.add(key);
    last=now;return all;
  };
  return {offerNew,offerAll,offer:(keys,now=Date.now())=>Boolean(offerNew(keys,now))};
}
const radarLabels={
 invoice_below_total:'Corrigir fatura externa abaixo do total apurado',
 review_sent:'Conferir fechamento enviado',
 rate_expiring:'Revisar vigência de tarifas',
 review_billed:'Conferir crédito no banco',
 complete_invoice:'Conferir registro da fatura externa',
 review_draft:'Revisar rascunho'
};
export const radarLabel=code=>Object.hasOwn(radarLabels,code)?radarLabels[code]:null;
export const radarKey=item=>JSON.stringify([item.code,item.contractId,item.month,item.until??'']);
// A blocking pendency hard-stops its closing (it cannot be marked billed or
// paid while value is missing), so the radar announces it in full on arrival
// even while the panel itself stays collapsed to its badge (Santa Clara H5,
// corrected 29/12/2026: the badge alone hid the block until the operator
// tapped it, and a block must be seen without any interaction).
const radarBlockingCodes=new Set(['invoice_below_total']);
export const radarBlocking=item=>radarBlockingCodes.has(item?.code);
