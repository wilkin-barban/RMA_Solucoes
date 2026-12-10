// A projection for the operator, not a tool for the model. The panel currently grants
// authenticated users the same record-read scope; verify every supplied relation here.
export function operationalGuidance(db,{clientId,contractId,month,entryId}) {
  const contract=db.prepare('SELECT 1 FROM contracts c JOIN clients u ON u.id=c.client_id WHERE c.id=? AND u.id=? AND c.deleted_at IS NULL AND u.deleted_at IS NULL').get(contractId,clientId);
  if(!contract)return null;
  const close=db.prepare('SELECT state, invoice_number IS NOT NULL AND length(trim(invoice_number))>0 AND invoice_total_cents IS NOT NULL AS hasInvoice FROM monthly_closings WHERE contract_id=? AND month=?').get(contractId,month);
  const hasVisits=Boolean(db.prepare('SELECT 1 FROM service_entries WHERE contract_id=? AND date>=? AND date<=? LIMIT 1').get(contractId,month+'-01',month+'-31'));
  let next;
  if(!close)next='create_closing';
  else if(close.state==='DRAFT')next='review_draft';
  else if(close.state==='PAID')next='paid';
  else if(!close.hasInvoice)next='register_invoice';
  else next=close.state==='SENT'?'mark_billed':'verify_credit';
  let visit=null;
  if(entryId){
    const entry=db.prepare('SELECT 1 FROM service_entries WHERE id=? AND contract_id=? AND date>=? AND date<=?').get(entryId,contractId,month+'-01',month+'-31');
    if(!entry)return null;
    if(close?.state==='PAID')visit='paid_locked';
    else if(close&&close.state!=='DRAFT')visit='month_locked';
    else if(!db.prepare('SELECT 1 FROM entry_equipments e JOIN equipments m ON m.id=e.equipment_id WHERE e.entry_id=? AND m.client_id=? LIMIT 1').get(entryId,clientId))visit='link_equipment';
    else if(!db.prepare('SELECT 1 FROM parts WHERE entry_id=? AND client_id=? LIMIT 1').get(entryId,clientId))visit='register_part';
    else visit='no_known_block';
  }
  const reminder=next==='paid'?null:
    ['month_locked','link_equipment','register_part'].includes(visit)?visit:
    (!close&&!hasVisits)?null:next;
  return {month:next,visit,reminder};
}
