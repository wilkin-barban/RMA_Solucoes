import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { loadConfig } from '../src/config.js';
import { visitBreakdown } from '../src/services/support-operational.js';
import { calculateEntry } from '../src/services/calculation.js';

const month='2026-12', now='2026-12-10T12:00:00.000Z';
async function fixture(t) {
  const db=openDatabase(':memory:');
  const [user,clientId,contractId,entryId,otherClient,otherContract,otherEntry,equipmentId]=Array.from({length:8},()=>randomUUID());
  db.prepare('INSERT INTO users(id,email,name,password_hash,created_at) VALUES(?,?,?,?,?)').run(user,'qa@example.test','QA','not-used',now);
  db.prepare('INSERT INTO clients(id,name,created_at) VALUES(?,?,?)').run(clientId,'Never projected',now);
  db.prepare('INSERT INTO clients(id,name,created_at) VALUES(?,?,?)').run(otherClient,'Other client',now);
  for(const [c,id] of [[clientId,contractId],[otherClient,otherContract]])db.prepare('INSERT INTO contracts(id,client_id,billing_mode,created_at) VALUES(?,?,?,?)').run(id,c,'HOURLY_FROM_FIRST_VISIT',now);
  for(const [id,contract] of [[entryId,contractId],[otherEntry,otherContract]])db.prepare("INSERT INTO service_entries(id,client_uuid,contract_id,date,attendance,created_at,updated_at,note) VALUES(?,?,?,?,'ABSENCE',?,?,?)").run(id,randomUUID(),contract,'2026-12-10',now,now,'Private note not projected');
  const app=buildApp({db,config:loadConfig({}),supportFetch:async()=>assert.fail('Operational guidance must not contact DeepSeek')});
  t.after(async()=>{await app.close();db.close();});await app.ready();
  // R8-OBS-06: data projections require a session-bound token, so the fixture carries a
  // live session row for its sid (a legacy token without sid is refused, tested below).
  const sid=randomUUID();
  db.prepare('INSERT INTO refresh_tokens (id,user_id,token_hash,expires_at,session_started_at,created_at,session_id) VALUES (?,?,?,?,?,?,?)')
    .run(randomUUID(),user,'fixture-'+sid,'2999-01-01T00:00:00.000Z',now,now,sid);
  const token=app.jwt.sign({sub:user,sid});
  const legacyToken=app.jwt.sign({sub:user});
  const request=(over={},auth=true)=>app.inject({method:'GET',url:'/api/support/operational?'+new URLSearchParams({clientId,contractId,month,...over}),headers:auth?{authorization:'Bearer '+token}:{}});
  const close=(state,invoice=false)=>{
    db.prepare('INSERT INTO monthly_closings(id,contract_id,month,state,created_at,updated_at,invoice_number,invoice_total_cents) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(contract_id,month) DO UPDATE SET state=excluded.state,invoice_number=excluded.invoice_number,invoice_total_cents=excluded.invoice_total_cents').run(randomUUID(),contractId,month,state,now,now,invoice?'PRIVATE-INVOICE':null,invoice?21000:null);
  };
  const equip=()=>{db.prepare('INSERT INTO equipments(id,client_id,name,created_at) VALUES(?,?,?,?)').run(equipmentId,clientId,'Never projected equipment',now);
    db.prepare('INSERT INTO entry_equipments(entry_id,equipment_id) VALUES(?,?)').run(entryId,equipmentId);};
  const radar=(auth=true)=>app.inject({method:'GET',url:'/api/support/radar',headers:auth?{authorization:'Bearer '+token}:{}});
  return {radar,request,close,db,clientId,contractId,entryId,otherClient,otherContract,otherEntry,equip,app,legacyToken};
}
test('visit calculation projection respects scope and uses the resolved calculation',async t=>{
 const f=await fixture(t), scope={clientId:f.clientId,contractId:f.contractId,month,entryId:f.entryId};
 f.db.prepare("UPDATE service_entries SET attendance='BILLED',start_time='08:00',end_time='19:00' WHERE id=?").run(f.entryId);
 f.db.prepare("INSERT INTO rate_schedules(id,contract_id,effective_from,normal_start,normal_end,extra_end,normal_rate_cents,extra_rate_cents,special_rate_cents,created_at) VALUES(?,?,'2026-01-01','08:00','18:00','22:00',10000,15000,20000,?)").run(randomUUID(),f.contractId,now);
 f.equip();
 const equipment=f.db.prepare('SELECT equipment_id AS id FROM entry_equipments WHERE entry_id=?').get(f.entryId).id;
 f.db.prepare('INSERT INTO parts (id,client_id,entry_id,equipment_id,name,cost_cents,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(randomUUID(),f.clientId,f.entryId,equipment,'Filtro',3500,now,now);
 const expected=calculateEntry(f.db,f.contractId,f.db.prepare('SELECT * FROM service_entries WHERE id=?').get(f.entryId));
 const before=f.db.serialize(), result=visitBreakdown(f.db,scope);
 assert.deepEqual(result.minutes,{normal:expected.normalMinutes,extra:expected.extraMinutes,special:expected.specialMinutes,total:expected.totalMinutes});
 assert.equal(result.amountCents,expected.amountCents);
 assert.equal(result.rates.normal,expected.schedule.normalRateCents);
 assert.equal(result.effectiveFrom,expected.schedule.effectiveFrom);
 assert.deepEqual(result.parts,[{name:'Filtro',costCents:3500}]);
 assert.equal(result.partsCents,3500);
 for(const override of [{clientId:f.otherClient},{contractId:f.otherContract},{month:'2026-11'},{entryId:f.otherEntry},{entryId:randomUUID()}]) assert.equal(visitBreakdown(f.db,{...scope,...override}),null);
 assert.deepEqual(f.db.serialize(),before);
 f.db.prepare("UPDATE service_entries SET attendance='UNBILLED_SERVICE',start_time='08:00',end_time='09:00' WHERE id=?").run(f.otherEntry);
 assert.equal(visitBreakdown(f.db,{clientId:f.otherClient,contractId:f.otherContract,month,entryId:f.otherEntry}).amountCents,0);
});

test('month next-step projection follows closing and invoice states without disclosing or writing',async t=>{
 const f=await fixture(t);
 const a=await f.request();assert.equal(a.statusCode,200);assert.deepEqual(a.json(),{month:'create_closing',visit:null,reminder:'create_closing'});
 assert.equal((await f.request({month:'2026-11'})).json().reminder,null);
 for(const [state,invoice,code] of [['DRAFT',false,'review_draft'],['SENT',false,'register_invoice'],['SENT',true,'mark_billed'],['BILLED',false,'register_invoice'],['BILLED',true,'verify_credit'],['PAID',true,'paid']]){
   f.close(state,invoice);const before=f.db.serialize();
   const r=await f.request();assert.equal(r.statusCode,200);assert.equal(r.json().month,code);
   assert.equal(r.json().reminder,state==='PAID'?null:code);
   assert.doesNotMatch(r.body,/PRIVATE|21000|Never projected/);assert.deepEqual(f.db.serialize(),before);
 }
});
test('visit guidance distinguishes no equipment, missing part and locked or paid month',async t=>{
 const f=await fixture(t), q={entryId:f.entryId};
 const read=async()=> (await f.request(q)).json();
 assert.equal((await read()).visit,'link_equipment');
 f.equip();assert.equal((await read()).visit,'register_part');
 f.close('SENT');assert.deepEqual(await read(),{month:'register_invoice',visit:'month_locked',reminder:'month_locked'});
 f.close('PAID',true);assert.deepEqual(await read(),{month:'paid',visit:'paid_locked',reminder:null});
});
test('operational guidance requires authentication and matching active client, contract, month and entry',async t=>{
 const f=await fixture(t);
 assert.equal((await f.request({},false)).statusCode,401);
 assert.equal((await f.request({month:'2026-13'})).statusCode,400);
 assert.equal((await f.request({override:'yes'})).statusCode,400);
 assert.equal((await f.request({clientId:f.otherClient})).statusCode,404);
 assert.equal((await f.request({entryId:f.otherEntry})).statusCode,404);
 assert.equal((await f.request({month:'2026-11',entryId:f.entryId})).statusCode,404);
 f.db.prepare('UPDATE clients SET deleted_at=? WHERE id=?').run(now,f.clientId);
 assert.equal((await f.request()).statusCode,404);
});

test('radar returns only three actionable pointers, ordered and private, without touching the DB',async t=>{
 const f=await fixture(t);
 const date=new Date().toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'});
 const month=date.slice(0,7);
 const add=(contract,month,state)=>f.db.prepare('INSERT INTO monthly_closings(id,contract_id,month,state,created_at,updated_at) VALUES(?,?,?,?,?,?)').run(randomUUID(),contract,month,state,now,now);
 const rate=(contract,from,to)=>f.db.prepare("INSERT INTO rate_schedules(id,contract_id,effective_from,effective_to,normal_start,normal_end,extra_end,normal_rate_cents,extra_rate_cents,special_rate_cents,created_at) VALUES(?,?,?,?,'08:00','18:00','22:00',100,200,300,?)").run(randomUUID(),contract,from,to,now);
 const next=new Date(date+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);
 rate(f.otherContract,date,date);
 add(f.contractId,'2000-01','PAID');add(f.contractId,'2000-02','DRAFT');add(f.contractId,'2000-03','BILLED');add(f.otherContract,'2000-04','SENT');
 add(f.otherContract,'9999-12','SENT');
 const before=f.db.serialize();
 assert.equal((await f.radar(false)).statusCode,401);
 const result=await f.radar();assert.equal(result.statusCode,200);
 assert.equal(result.headers['cache-control'],'no-store');
 assert.deepEqual(result.json().items,[
   {code:'review_sent',clientId:f.otherClient,contractId:f.otherContract,month:'2000-04'},
   {code:'rate_expiring',clientId:f.otherClient,contractId:f.otherContract,month,until:date},
   {code:'complete_invoice',clientId:f.clientId,contractId:f.contractId,month:'2000-03'}
 ]);
 assert.equal(result.json().total,4,'the total counts the pendency the three-item listing leaves out');
 assert.doesNotMatch(result.body,/Never projected|Other client|"invoice[^"]*":|"amount[^"]*":/);
 assert.deepEqual(f.db.serialize(),before);
 rate(f.otherContract,next.toISOString().slice(0,10),null);
 f.db.prepare("UPDATE monthly_closings SET invoice_number='SENSITIVE',invoice_total_cents=15000 WHERE contract_id=? AND month='2000-03'").run(f.contractId);
 assert.deepEqual((await f.radar()).json().items.map(x=>x.code),['review_sent','review_billed','review_draft']);
 f.db.prepare('UPDATE contracts SET active=0 WHERE id=?').run(f.contractId);
 f.db.prepare('UPDATE clients SET deleted_at=? WHERE id=?').run(now,f.otherClient);
 assert.deepEqual((await f.radar()).json(),{items:[],total:0});
});

test('R8-OBS-06: a legacy token without sid cannot read operational or radar projections',async t=>{
  const f=await fixture(t);
  const headers={authorization:'Bearer '+f.legacyToken};
  const operational=await f.app.inject({method:'GET',headers,
    url:'/api/support/operational?'+new URLSearchParams({clientId:f.clientId,contractId:f.contractId,month})});
  assert.equal(operational.statusCode,401);
  const radar=await f.app.inject({method:'GET',url:'/api/support/radar',headers});
  assert.equal(radar.statusCode,401);
});
