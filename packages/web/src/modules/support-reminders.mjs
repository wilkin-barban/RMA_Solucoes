const messages={
  create_closing:'Ainda não há fechamento para este mês. Abra Fechamento para revisar e preparar o rascunho.',
  review_draft:'O fechamento está em rascunho. Revise visitas e peças antes de enviar para conferência.',
  register_invoice:'Falta registrar a fatura externa deste fechamento.',
  invoice_below_total:'A fatura externa registrada está abaixo do total apurado: enquanto faltar valor, o fechamento não pode ser marcado como faturado nem pago. Corrija ou reemita a fatura para avançar.',
  mark_billed:'A fatura externa já está registrada. Confira os dados antes de marcar como faturado.',
  verify_credit:'O fechamento está faturado. Confira se o crédito entrou no banco antes de registrar o pagamento.',
  paid:'O fechamento consta como pago no painel; não há ação pendente aqui.',
  paid_locked:'Este mês consta como pago. Não reabra por conta própria; fale com o suporte.',
  month_locked:'O fechamento bloqueou alterações neste mês. Confira a situação em Fechamento antes de editar ou anexar.',
  link_equipment:'Este lançamento não tem máquina vinculada. Isso não bloqueia editar a visita, mas impede cadastrar a peça e anexar fotos dela.',
  register_part:'A visita tem máquina vinculada, mas ainda não tem peça cadastrada. As fotos são anexadas a uma peça.',
  no_known_block:'Não encontrei bloqueio de fechamento, máquina ou peça. Se o problema persistir, confira o erro exibido no formulário.'
};
export const guidanceMessage=code=>Object.hasOwn(messages,code)?messages[code]:null;
export const canOpenClosing=code=>['create_closing','review_draft','register_invoice','invoice_below_total','mark_billed','verify_credit','month_locked'].includes(code);
export const operationalModules=new Set(['overview','entries','closing']);
// Auditoria final 17/12: 45 s de silêncio fazia os avisos de fatura e radar
// reabrirem durante o mesmo trabalho. Um aviso por contexto e estado, com
// dez minutos entre avisos automáticos; o operador pode sempre abrir a
// mascote ou as notificações por si.
export function createReminderGate(quietMs=600000){
  let last=-Infinity;
  const seen=new Set();
  return {offer(scope,code,now=Date.now()){
    if(!scope||!guidanceMessage(code)||now-last<quietMs)return false;
    const key=JSON.stringify([scope,code]);
    if(seen.has(key)||seen.size>=256)return false;
    seen.add(key);last=now;
    return true;
  }};
}

export function reminderScope(scope, code){
  if(!scope?.clientId||!scope.contractId||!scope.month)return null;
  const visitSpecific=code==='link_equipment'||code==='register_part';
  return JSON.stringify([scope.clientId,scope.contractId,scope.month,visitSpecific?scope.entryId??'':'']);
}
