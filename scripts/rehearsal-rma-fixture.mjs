import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import Database from 'better-sqlite3';
import { hashPassword } from './packages/backend/src/auth.js';

const [phase] = process.argv.slice(2);
const path = '/app/data/rollback-fixture.json';
const email = 'rma-rollback@example.invalid';
const password = process.env.REHEARSAL_PASSWORD;
assert.ok(password?.length >= 32, 'synthetic credentials required');
assert.equal(process.env.DATABASE_PATH, '/app/data/rma.db');
assert.equal(process.env.PHOTOS_DIR, '/app/data/photos');
const db = new Database(process.env.DATABASE_PATH, { timeout: 5000, fileMustExist: true });
let bearer;

async function request(method, url, data, expected = 200) {
  const headers = {};
  if (bearer) headers.authorization = 'Bearer ' + bearer;
  if (data !== undefined && !(data instanceof FormData)) headers['content-type'] = 'application/json';
  const r = await fetch('http://127.0.0.1:3000' + url, {
    method, headers,
    body: data instanceof FormData ? data : data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(10000),
  });
  const bytes = Buffer.from(await r.arrayBuffer());
  const type = r.headers.get('content-type') ?? '';
  const body = type.includes('json') ? JSON.parse(bytes.toString()) : bytes;
  assert.equal(r.status, expected, [method, url, body?.error ?? 'response'].join(' '));
  return { body, type };
}
const j = async (m,p,b,s) => (await request(m,p,b,s)).body;
const get = p => j('GET',p);
const post = (p,b,s=201) => j('POST',p,b,s);
const sha = b => createHash('sha256').update(b).digest('hex');

function crc32(b) {
  let c = 0xffffffff;
  for (const byte of b) {
    c ^= byte;
    for (let j = 0; j < 8; j++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(name,data) {
  const b=Buffer.concat([Buffer.from(name),data]), n=Buffer.alloc(4), t=Buffer.alloc(4);
  n.writeUInt32BE(data.length); t.writeUInt32BE(crc32(b));
  return Buffer.concat([n,b,t]);
}
function png(red) {
  const head=Buffer.from([0,0,0,1,0,0,0,1,8,2,0,0,0]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),
    chunk('IDAT',deflateSync(Buffer.from([0,red,15,25]))),chunk('IEND',Buffer.alloc(0))]);
}
function form(bytes,label) {
  const f = new FormData();
  f.set('kind','BEFORE');
  f.set('file',new Blob([bytes],{type:'image/png'}),label+'.png');
  return f;
}
async function createVisit(client, date, red, treatment) {
  const payload = { clientUuid:randomUUID(), contractId:client.contractId, date,
    attendance:'BILLED', start:'08:00', end:'09:00', equipmentIds:[], materials:[] };
  if (treatment) payload.chargeTreatment=treatment;
  const entry = await post('/api/entries',payload);
  const part = await post('/api/parts',{entryId:entry.id,equipmentId:client.equipmentId,name:'Peça de teste',costCents:3500});
  const bytes=png(red);
  const photo=await post('/api/parts/'+part.id+'/photos',form(bytes,'foto-sintetica'));
  return { id:entry.id, date, part:part.id, photo:photo.id, sha:sha(bytes) };
}
function pdfText(bytes) {
  assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  assert.match(bytes.toString('latin1'),/\/MediaBox\s*\[0 0 595\.28 841\.89\]/);
  const raw=bytes.toString('latin1'), out=[];
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const start=m.index+m[0].length, end=raw.indexOf('endstream',start);
    if (end<0) continue;
    try { out.push(inflateSync(bytes.subarray(start,end)).toString('latin1')); } catch {}
  }
  return [...out.join('\n').matchAll(/<([0-9a-fA-F]+)>/g)].map(m=>Buffer.from(m[1],'hex').toString('latin1')).join('');
}
async function verifyVisit(v) {
  const row=await get('/api/entries/'+v.id);
  assert.equal(row.date,v.date,'historical visit date');
  const items=await get('/api/parts/'+v.part+'/photos');
  assert.ok(items.some(x=>x.id===v.photo),'photo linked to the same part');
  const response=await request('GET','/api/parts/'+v.part+'/photos/'+v.photo);
  assert.match(response.type,/image\/png/);
  assert.equal(sha(response.body),v.sha,'downloaded photo bytes');
}
async function verify(f) {
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
  await verifyVisit(f.legacy);
  const doc=await request('GET','/api/closings/'+f.closingId+'/pdf');
  assert.match(doc.type,/application\/pdf/);
  const text=pdfText(doc.body);
  for (const expected of ['BILLED','NF-ENSAIO-123','1.435,00']) assert.ok(text.includes(expected),'PDF value '+expected);
  if(f.promoted) await verifyVisit(f.promoted);
}
try {
  if (phase==='seed') {
    db.prepare('INSERT INTO users (id,email,name,password_hash,created_at) VALUES(?,?,?,?,?)')
      .run(randomUUID(),email,'Operador de ensaio',hashPassword(password),new Date().toISOString());
  }
  const login=await post('/api/auth/login',{email,password},200);
  assert.ok(login.accessToken);
  bearer=login.accessToken;
  let f;
  if (phase==='seed') {
    const client=await post('/api/clients',{name:'Empresa fictícia do ensaio',cnpj:'11222333000181'});
    const contract=await post('/api/contracts',{clientId:client.id,billingMode:'HOURLY_FROM_FIRST_VISIT',contractType:'FIXED_MONTHLY',monthlyFeeCents:120000});
    await post('/api/contracts/'+contract.id+'/rates',{effectiveFrom:'2026-01-01',normalStart:'08:00',normalEnd:'18:00',extraEnd:'22:00',normalRateCents:20000,extraRateCents:28600,specialRateCents:33000,lunchMinutes:60,dinnerMinutes:60});
    const equipment=await post('/api/equipments',{clientId:client.id,name:'Equipamento fictício',category:'flow'});
    f={contractId:contract.id,equipmentId:equipment.id};
    f.legacy=await createVisit(f,'2026-09-02',40,'EXTRA');
    const cols=db.pragma("table_info('part_photos')");
    if(cols.some(c=>c.name==='content_hash')) db.prepare('UPDATE part_photos SET content_hash=NULL WHERE id=?').run(f.legacy.photo);
    const close=await post('/api/closings',{contractId:contract.id,month:'2026-09'});
    f.closingId=close.id;
    await post('/api/closings/'+close.id+'/transition',{to:'SENT'},200);
    await j('PUT','/api/closings/'+close.id+'/invoice',{number:'NF-ENSAIO-123',totalCents:143500,issuedAt:'2026-09-30'});
    await post('/api/closings/'+close.id+'/transition',{to:'BILLED'},200);
    writeFileSync(path,JSON.stringify(f),{mode:0o600});
    await verify(f);
    console.log('previous baseline: SQLite OK, historical visit, legacy photo and billed PDF BRL 1435.00 verified');
  } else if (phase==='promote') {
    f=JSON.parse(readFileSync(path,'utf8'));
    await verify(f);
    f.promoted=await createVisit(f,'2026-10-06',180,'EXTRA');
    const duplicate=await request('POST','/api/parts/'+f.promoted.part+'/photos',form(png(180),'outro-nome'),409);
    assert.match(duplicate.body.error,/duplicate/);
    writeFileSync(path,JSON.stringify(f),{mode:0o600});
    await verify(f);
    console.log('current pair: inherited records OK; new visit and photo written, same-column duplicate rejected');
  } else if (phase==='rollback') {
    f=JSON.parse(readFileSync(path,'utf8'));
    assert.ok(f.promoted,'new-version fixture required to prove writes survive rollback');
    await verify(f);
    console.log('rollback: SQLite integrity and foreign keys OK, both visits and photos preserved, billed PDF BRL 1435.00');
  } else throw new Error('Unknown fixture phase');
} finally { db.close(); }
