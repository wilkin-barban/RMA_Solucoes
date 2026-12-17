import { calculateEntry } from './calculation.js';

export function visitBreakdown(db,{clientId,contractId,month,entryId}) {
  const entry=db.prepare(`SELECT e.* FROM service_entries e JOIN contracts c ON c.id=e.contract_id
    JOIN clients u ON u.id=c.client_id WHERE e.id=? AND c.id=? AND u.id=?
    AND c.deleted_at IS NULL AND u.deleted_at IS NULL AND e.date>=? AND e.date<=?`).get(entryId??null,contractId,clientId,month+'-01',month+'-31');
  if(!entry)return null;
  const closing=db.prepare('SELECT state,snapshot_json FROM monthly_closings WHERE contract_id=? AND month=?').get(contractId,month);
  const snapshot=closing?.state!=='DRAFT'&&closing?.snapshot_json?JSON.parse(closing.snapshot_json):null;
  const calculation=snapshot?snapshot.entries.find(item=>item.id===entryId):calculateEntry(db,contractId,entry);
  if(!calculation)return null;
  const schedule=calculation.schedule;
  const parts=snapshot?snapshot.parts.filter(part=>part.entryId===entryId).map(({name,costCents})=>({name,costCents})):
    db.prepare('SELECT name,cost_cents AS costCents FROM parts WHERE entry_id=? AND client_id=? ORDER BY created_at,id').all(entryId,clientId);
  return {minutes:{normal:calculation.normalMinutes,extra:calculation.extraMinutes,special:calculation.specialMinutes,total:calculation.totalMinutes},
    workedMinutes:calculation.workedMinutes,amountCents:calculation.amountCents,included:calculation.included,holiday:calculation.holiday,
    effectiveFrom:schedule?.effectiveFrom??null,
    rates:{normal:schedule?.normalRateCents??null,extra:schedule?.extraRateCents??null,special:schedule?.specialRateCents??null},
    bands:{normalStart:schedule?.normalStart??null,normalEnd:schedule?.normalEnd??null,extraEnd:schedule?.extraEnd??null},
    parts,partsCents:parts.reduce((sum,part)=>sum+part.costCents,0)};
}

// A projection for the operator, not a tool for the model. The panel currently grants
// authenticated users the same record-read scope; verify every supplied relation here.
// The total a sent closing was frozen at, read the same way the closings
// routes read it: the snapshot totals of a non-DRAFT closing.
const frozenTotalCents = close => {
  if (!close || close.state === 'DRAFT' || !close.snapshot_json) return null;
  try { const value = JSON.parse(close.snapshot_json)?.totals?.amountCents; return Number.isSafeInteger(value) && value >= 0 ? value : null; }
  catch { return null; }
};
// A registered invoice below the frozen total blocks billing and payment
// (PR #45), so "invoice registered" alone must never read as "ready to bill":
// the guidance names the block instead of the advance (reauditoria 17/12, N1).
export const invoiceBelowFrozenTotal = close => {
  if (!close?.hasInvoice) return false;
  const frozen = frozenTotalCents(close);
  return frozen !== null && Number.isSafeInteger(close.invoice_total_cents) && close.invoice_total_cents < frozen;
};

export function operationalGuidance(db,{clientId,contractId,month,entryId}) {
  const contract=db.prepare('SELECT 1 FROM contracts c JOIN clients u ON u.id=c.client_id WHERE c.id=? AND u.id=? AND c.deleted_at IS NULL AND u.deleted_at IS NULL').get(contractId,clientId);
  if(!contract)return null;
  const close=db.prepare('SELECT state, invoice_total_cents, snapshot_json, invoice_number IS NOT NULL AND length(trim(invoice_number))>0 AND invoice_total_cents IS NOT NULL AS hasInvoice FROM monthly_closings WHERE contract_id=? AND month=?').get(contractId,month);
  const hasVisits=Boolean(db.prepare('SELECT 1 FROM service_entries WHERE contract_id=? AND date>=? AND date<=? LIMIT 1').get(contractId,month+'-01',month+'-31'));
  let next;
  if(!close)next='create_closing';
  else if(close.state==='DRAFT')next='review_draft';
  else if(close.state==='PAID')next='paid';
  else if(!close.hasInvoice)next='register_invoice';
  else if(invoiceBelowFrozenTotal(close))next='invoice_below_total';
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

// Same authenticated read scope as the current panel. No free text, financial
// amounts or customer identities are projected, only navigation identifiers.
const dateInBrazil = new Intl.DateTimeFormat('en-CA', {
  timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'
});
export function operationalRadar(db, now=new Date(), scope=null){
  const today=dateInBrazil.format(now);
  const month=today.slice(0,7);
  // The three-item limit is deliberate (the radar lists the most urgent
  // pendencies, with the caller's scope filtered inside the query before
  // the limit), but the answer also carries the full count, so the panel
  // can say how many pendencies it is not listing (post-#52, H2).
  const tasksCte=`
    WITH live AS (
      SELECT c.id, c.client_id, c.contract_type FROM contracts c JOIN clients u ON u.id=c.client_id
      WHERE c.active=1 AND c.deleted_at IS NULL AND u.deleted_at IS NULL
       AND (@clientId IS NULL OR c.client_id=@clientId)
       AND (@contractId IS NULL OR c.id=@contractId)
    ), ranked_rates AS (
      SELECT r.contract_id, r.effective_to,
        row_number() OVER (PARTITION BY r.contract_id ORDER BY r.effective_from DESC, r.created_at DESC, r.id DESC) AS rank
      FROM rate_schedules r JOIN live c ON c.id=r.contract_id
      WHERE c.contract_type='VARIABLE' AND r.effective_from<=@today AND (r.effective_to IS NULL OR r.effective_to>=@today)
    ), tasks AS (
      SELECT CASE WHEN m.state='SENT' AND length(trim(coalesce(m.invoice_number,'')))>0 AND m.invoice_total_cents IS NOT NULL
          AND json_extract(m.snapshot_json,'$.totals.amountCents') IS NOT NULL
          AND m.invoice_total_cents < CAST(json_extract(m.snapshot_json,'$.totals.amountCents') AS INTEGER) THEN 'invoice_below_total'
        WHEN m.state='SENT' THEN 'review_sent' WHEN m.state='BILLED' THEN
          CASE WHEN length(trim(m.invoice_number))>0 AND m.invoice_total_cents IS NOT NULL THEN 'review_billed' ELSE 'complete_invoice' END
          ELSE 'review_draft' END AS code,
        c.client_id AS clientId,c.id AS contractId,m.month AS month,NULL AS until,
        CASE WHEN m.state='SENT' AND length(trim(coalesce(m.invoice_number,'')))>0 AND m.invoice_total_cents IS NOT NULL
          AND json_extract(m.snapshot_json,'$.totals.amountCents') IS NOT NULL
          AND m.invoice_total_cents < CAST(json_extract(m.snapshot_json,'$.totals.amountCents') AS INTEGER) THEN 1
        WHEN m.state='SENT' THEN 2 WHEN m.state='BILLED' THEN 3 ELSE 4 END AS priority
      FROM monthly_closings m JOIN live c ON c.id=m.contract_id
      WHERE m.state IN ('SENT','BILLED','DRAFT') AND m.month<=@month
       AND (@scopeMonth IS NULL OR m.month=@scopeMonth)
      UNION ALL
      SELECT 'rate_expiring',c.client_id,c.id,@month,r.effective_to,2
      FROM ranked_rates r JOIN live c ON c.id=r.contract_id
      WHERE r.rank=1 AND r.effective_to<=date(@today,'+7 days')
       AND (@scopeMonth IS NULL OR @month=@scopeMonth) AND NOT EXISTS (
        SELECT 1 FROM rate_schedules s WHERE s.contract_id=c.id
         AND s.effective_from<=date(r.effective_to,'+1 day')
         AND (s.effective_to IS NULL OR s.effective_to>r.effective_to)
      )
    )`;
  const params={today,month,clientId:scope?.clientId??null,contractId:scope?.contractId??null,scopeMonth:scope?.month??null};
  const items=db.prepare(`${tasksCte}
    SELECT code,clientId,contractId,month,until FROM tasks
    ORDER BY priority,coalesce(until,month),contractId LIMIT 3
  `).all(params);
  const total=db.prepare(`${tasksCte}
    SELECT count(*) AS total FROM tasks
  `).get(params).total;
  return {items:items.map(({until,...item})=>until?{...item,until}:item),total};
}
