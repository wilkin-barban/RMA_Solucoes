import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload, config } from './helpers.mjs';
import { inflateSync } from 'node:zlib';

test('closed months block entry and rate changes until an audited reopen', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    assert.equal(closing.statusCode, 201);
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'BILLED' } })).statusCode, 409);
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.json().state, 'SENT');
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) })).statusCode, 409);
    assert.equal((await app.inject({ method: 'PUT', url: `/api/entries/${entry.json().id}`, headers, payload: entryPayload({ contractId }) })).statusCode, 409);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${entry.json().id}`, headers })).statusCode, 409);
    assert.equal((await app.inject({ method: 'POST', url: `/api/contracts/${contractId}/rates`, headers, payload: {
      effectiveFrom: '2026-09-15', effectiveTo: null, normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00',
      normalRateCents: 1, extraRateCents: 1, specialRateCents: 1
    } })).statusCode, 409);
    const reopened = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/reopen`, headers, payload: { reason: 'Ajuste solicitado pelo cliente' } });
    assert.equal(reopened.json().state, 'DRAFT');
    const detail = await app.inject({ method: 'GET', url: `/api/closings/${closing.json().id}`, headers });
    assert.deepEqual(detail.json().events.map(event => event.action), ['CREATE', 'TRANSITION', 'REOPEN']);
    assert.equal(detail.json().events.at(-1).reason, 'Ajuste solicitado pelo cliente');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${entry.json().id}`, headers })).statusCode, 204);
  } finally { await app.close(); }
});
test('monthly closing exposes a real A4 PDF with verified company data', async () => {
  const { app, headers, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    const pdf = await app.inject({ method: 'GET', url: `/api/closings/${closing.json().id}/pdf`, headers });
    assert.equal(pdf.statusCode, 200);
    assert.match(pdf.headers['content-type'], /application\/pdf/);
    assert.equal(pdf.rawPayload.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.rawPayload.includes(Buffer.from('/Title')), 'has document info');
    const inflated = [];
    const raw = pdf.rawPayload;
    for (let index = raw.indexOf('stream'); index !== -1; index = raw.indexOf('stream', index + 6)) {
      const start = index + 6 + (raw[index + 6] === 0x0d ? 2 : 1);
      const end = raw.indexOf('endstream', start);
      if (end === -1) continue;
      const body = raw.subarray(start, end);
      try { inflated.push(inflateSync(body).toString('latin1')); } catch { /* non-deflate stream */ }
    }
    const text = inflated.join('\n');
    const strings = [...text.matchAll(/<([0-9a-fA-F]+)>/g)].map(match => Buffer.from(match[1], 'hex').toString('latin1')).join('');
    assert.match(strings, /RMA Solu/, 'company name present in the content stream');
    assert.match(strings, /22\.248\.823\/0001-73/, 'CNPJ present in the content stream');
    assert.match(strings, /Total/, 'closing label present');
    assert.match(strings, /04h00|00h35|05h35/, 'worked-hour buckets present');
  } finally { await app.close(); }
});

test('a broken snapshot reports an actionable PDF failure and audits it', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const created = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    await app.inject({ method: 'POST', url: `/api/closings/${created.json().id}/transition`, headers, payload: { to: 'SENT' } });
    db.prepare("UPDATE monthly_closings SET snapshot_json = '{}' WHERE id = ?").run(created.json().id);
    const response = await app.inject({ method: 'GET', url: `/api/closings/${created.json().id}/pdf`, headers });
    assert.equal(response.statusCode, 500);
    assert.equal(response.json().error, 'pdf_generation_failed');
    assert.match(response.json().detail, /continua salvo/);
    assert.match(response.json().detail, /informe este código/);
    const event = db.prepare("SELECT action FROM audit_events WHERE entity = 'closing' AND action = 'closing.pdf_failed'").get();
    assert.ok(event);
  } finally { await app.close(); }
});

test('a draft stays live and freezes only when the closing is sent', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const first = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    assert.equal(closing.statusCode, 201);
    // Stale snapshots from older draft rows must not win over live data.
    db.prepare("UPDATE monthly_closings SET snapshot_json = '{\"totals\":{\"amountCents\":1}}' WHERE id = ?").run(closing.json().id);
    const live = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.ok(live.json().totals.amountCents > 1);
    const second = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-03' }) });
    assert.equal(second.statusCode, 201);
    const afterInsert = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(afterInsert.json().entries.length, 2);

    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.json().state, 'SENT');
    const frozen = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(frozen.json().entries.length, 2);
    assert.equal(frozen.json().totals.amountCents, afterInsert.json().totals.amountCents);
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-04' }) })).statusCode, 409);

    const reopened = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/reopen`, headers, payload: { reason: 'Ajuste do cliente' } });
    assert.equal(reopened.json().state, 'DRAFT');
    assert.equal((await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-09-04' }) })).statusCode, 201);
    const afterReopen = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    assert.equal(afterReopen.json().entries.length, 3);
    assert.equal(first.statusCode, 201);
  } finally { await app.close(); }
});

test('a draft PDF ignores a stale snapshot and uses the live month', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const created = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    db.prepare("UPDATE monthly_closings SET snapshot_json = '{}' WHERE id = ?").run(created.json().id);
    const pdf = await app.inject({ method: 'GET', url: `/api/closings/${created.json().id}/pdf`, headers });
    assert.equal(pdf.statusCode, 200);
    assert.equal(pdf.rawPayload.subarray(0, 5).toString(), '%PDF-');
  } finally { await app.close(); }
});

test('closing history events record the acting user', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const actorId = (await app.inject({ method: 'GET', url: '/api/auth/me', headers })).json().id;
    await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const created = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    const id = created.json().id;
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    const summary = await app.inject({ method: 'GET', url: `/api/contracts/${contractId}/months/2026-09/summary`, headers });
    const totalCents = summary.json().totals.amountCents;
    assert.equal((await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'INV-ACTOR-1', totalCents, issuedAt: '2026-09-30' } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'BILLED' } })).statusCode, 200);
    db.prepare('UPDATE clients SET cnpj = ? WHERE id = (SELECT client_id FROM contracts WHERE id = ?)').run('11222333000181', contractId);
    const paid = await app.inject({ method: 'POST', url: `/api/closings/${id}/payment`, headers, payload: { amountCents: totalCents, payerCnpj: '11.222.333/0001-81', pixReference: 'PIX-ACTOR-1' } });
    assert.equal(paid.statusCode, 200, paid.body);
    const reopened = await app.inject({ method: 'POST', url: `/api/closings/${id}/reopen`, headers, payload: { reason: 'Correção de histórico' } });
    assert.equal(reopened.statusCode, 200, reopened.body);
    const events = (await app.inject({ method: 'GET', url: `/api/closings/${id}`, headers })).json().events;
    assert.deepEqual(events.map(event => event.action), ['CREATE', 'TRANSITION', 'INVOICE_REGISTERED', 'TRANSITION', 'PAYMENT', 'REOPEN']);
    for (const event of events) {
      assert.equal(event.actorId, actorId, `${event.action} actorId`);
      assert.equal(event.actorName, 'Operador', `${event.action} actorName`);
    }
  } finally { await app.close(); }
});
