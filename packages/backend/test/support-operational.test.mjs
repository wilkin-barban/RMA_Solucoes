import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';
import { loadConfig } from '../src/config.js';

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
  const token=app.jwt.sign({sub:user});
  const request=(over={},auth=true)=>app.inject({method:'GET',url:'/api/support/operational?'+new URLSearchParams({clientId,contractId,month,...over}),headers:auth?{authorization:'Bearer '+token}:{}});
  const close=(state,invoice=false)=>{
    db.prepare('INSERT INTO monthly_closings(id,contract_id,month,state,created_at,updated_at,invoice_number,invoice_total_cents) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(contract_id,month) DO UPDATE SET state=excluded.state,invoice_number=excluded.invoice_number,invoice_total_cents=excluded.invoice_total_cents').run(randomUUID(),contractId,month,state,now,now,invoice?'PRIVATE-INVOICE':null,invoice?21000:null);
  };
  const equip=()=>{db.prepare('INSERT INTO equipments(id,client_id,name,created_at) VALUES(?,?,?,?)').run(equipmentId,clientId,'Never projected equipment',now);
    db.prepare('INSERT INTO entry_equipments(entry_id,equipment_id) VALUES(?,?)').run(entryId,equipmentId);};
  return {request,close,db,clientId,contractId,entryId,otherClient,otherContract,otherEntry,equip};
}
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
