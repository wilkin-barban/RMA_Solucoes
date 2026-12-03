import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { setup, entryPayload } from './helpers.mjs';

function pdfText(raw) {
  const streams = [];
  for (let i = raw.indexOf('stream'); i !== -1; i = raw.indexOf('stream', i + 6)) {
    const start = i + 6 + (raw[i + 6] === 0x0d ? 2 : 1);
    const end = raw.indexOf('endstream', start);
    if (end < 0) continue;
    try { streams.push(inflateSync(raw.subarray(start, end)).toString('latin1')); } catch { /* not a compressed content stream */ }
  }
  return [...streams.join('\n').matchAll(/<([0-9a-fA-F]+)>/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')).join('');
}

test('real fixed-contract PDF reflects frozen charges, invoice and payment', async t => {
  const ctx = await setup();
  const req = (method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
  const ok = (response, status = 200) => { assert.equal(response.statusCode, status, response.body); return response.json(); };
  try {
    const client = ok(await req('POST', '/api/clients', { name: 'Cliente PDF', cnpj: '11222333000181' }), 201);
    const contract = ok(await req('POST', '/api/contracts', { clientId: client.id, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'FIXED_MONTHLY', monthlyFeeCents: 120000 }), 201);
    ok(await req('POST', `/api/contracts/${contract.id}/rates`, { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 }), 201);
    const visit = ok(await req('POST', '/api/entries', entryPayload({ contractId: contract.id, start: '08:00', end: '09:00', chargeTreatment: 'EXTRA' })), 201);
    const equipment = ok(await req('POST', '/api/equipments', { clientId: client.id, name: 'Forno PDF', category: 'flow' }), 201);
    // A part is seeded like the existing parts-cost integration fixture; all closing operations use the public API.
    ctx.db.prepare('INSERT INTO parts (id,client_id,entry_id,equipment_id,name,cost_cents,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').run(randomUUID(), client.id, visit.id, equipment.id, 'Peça PDF', 3500, '2026-09-02', '2026-09-02');
    const id = ok(await req('POST', '/api/closings', { contractId: contract.id, month: '2026-09' }), 201).id;
    ok(await req('POST', `/api/closings/${id}/transition`, { to: 'SENT' }));
    ok(await req('PUT', `/api/closings/${id}/invoice`, { number: 'NF-PDF-123', totalCents: 143500, issuedAt: '2026-09-30' }));
    ok(await req('POST', `/api/closings/${id}/transition`, { to: 'BILLED' }));
    const pdf = async () => {
      const response = await req('GET', `/api/closings/${id}/pdf`);
      assert.equal(response.statusCode, 200); assert.match(response.headers['content-type'], /application\/pdf/);
      assert.equal(response.rawPayload.subarray(0, 5).toString(), '%PDF-');
      return pdfText(response.rawPayload).replace(/\u00a0/g, ' ');
    };
    const billed = await pdf();
    await t.test('fixed fee, extra, parts and total appear in billed PDF', () => {
      for (const figure of ['1.200,00', '200,00', '35,00', '1.435,00']) assert.ok(billed.includes(figure), `missing ${figure}`);
      assert.match(billed, /BILLED/);
    });
    await t.test('external invoice reference appears in billed PDF', () => assert.match(billed, /NF-PDF-123/));
    await t.test('billed PDF shows the invoice line with its amount, issue date and due date', () => {
      const invoiceLine = billed.split(/Fatura externa: /)[1]?.split(/Pagamento: |Detalhamento/)[0] ?? '';
      assert.match(invoiceLine, /^NF-PDF-123/);
      assert.match(invoiceLine, /R\$ 1\.435,00/, 'the invoice amount is on its own line, not only the closing total');
      assert.match(invoiceLine, /emitida em 30\/09\/2026/);
      assert.match(invoiceLine, /vencimento 30\/10\/2026/);
    });
    await t.test('a billed closing shows no invented payment line', () => assert.doesNotMatch(billed, /Pagamento:/));
    ok(await req('POST', `/api/closings/${id}/payment`, { amountCents: 143500, payerCnpj: '11222333000181', pixReference: 'PIX-PDF-123' }));
    const paid = await pdf();
    await t.test('paid PDF contains its state and total', () => {
      assert.match(paid, /PAID/);
      assert.match(paid, /1\.435,00/);
    });
    await t.test('paid PDF retains the external invoice reference', () => assert.match(paid, /NF-PDF-123/));
    await t.test('paid PDF contains the payment reference', () => assert.match(paid, /PIX-PDF-123/));
    await t.test('paid PDF shows the payment line with its date, amount and payer CNPJ', () => {
      const paymentLine = paid.split(/Pagamento: /)[1]?.split(/Detalhamento/)[0] ?? '';
      assert.match(paymentLine, /^\d{2}\/\d{2}\/\d{4}/, 'the payment date leads the line');
      assert.match(paymentLine, /PIX PIX-PDF-123/);
      assert.match(paymentLine, /R\$ 1\.435,00/, 'the paid amount is on its own line');
      assert.match(paymentLine, /pagador 11222333000181/);
    });
  } finally { await ctx.app.close(); }
});
