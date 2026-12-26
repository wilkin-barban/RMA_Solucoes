import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { setup, entryPayload } from './helpers.mjs';

function pdfStreams(raw) {
  const streams = [];
  for (let i = raw.indexOf('stream'); i !== -1; i = raw.indexOf('stream', i + 6)) {
    const start = i + 6 + (raw[i + 6] === 0x0d ? 2 : 1);
    const end = raw.indexOf('endstream', start);
    if (end < 0) continue;
    try { streams.push(inflateSync(raw.subarray(start, end)).toString('latin1')); } catch { /* not a compressed content stream */ }
  }
  return streams;
}

function pdfText(raw) {
  return [...pdfStreams(raw).join('\n').matchAll(/<([0-9a-fA-F]+)>/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')).join('');
}

function assertIdentityLayout(raw) {
  const page = pdfStreams(raw).find(stream => pdfTextFromStream(stream).includes('CNPJ do cliente:'));
  assert.ok(page, 'client identity is on an actual page');
  const rows = [...page.matchAll(/BT\s+([\s\S]*?)ET/g)].map(([, block]) => {
    const matrix = block.match(/1 0 0 1 ([\d.]+) ([\d.]+) Tm/);
    return { text: pdfTextFromStream(block), x: Number(matrix?.[1]), y: Number(matrix?.[2]) };
  });
  const client = rows.find(row => row.text.startsWith('Cliente:'));
  const lastName = rows.find(row => row.text.includes('identificação'));
  const cnpj = rows.find(row => row.text.startsWith('CNPJ do cliente:'));
  const contract = rows.find(row => row.text.startsWith('Contrato:'));
  assert.ok(client && lastName && cnpj && contract, 'long client name, CNPJ and contract have text positions');
  for (const row of [client, lastName, cnpj, contract]) assert.ok(row.x >= 48 && row.x <= 547 && row.y > 48 && row.y < 794, 'identity remains inside A4 margins');
  assert.ok(client.y > lastName.y && lastName.y > cnpj.y && cnpj.y > contract.y, 'wrapped name and identity lines do not overlap');
}

function pdfTextFromStream(stream) {
  return [...stream.matchAll(/<([0-9a-fA-F]+)>/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')).join('');
}

test('real fixed-contract PDF reflects frozen charges, invoice and payment', async t => {
  const ctx = await setup();
  const req = (method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
  const ok = (response, status = 200) => { assert.equal(response.statusCode, status, response.body); return response.json(); };
  try {
    const clientName = 'Cliente PDF com nome empresarial suficientemente longo para verificar a quebra de linha no documento A4 sem perder sua identificação';
    const client = ok(await req('POST', '/api/clients', { name: clientName, cnpj: '11222333000181' }), 201);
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
      assert.match(response.rawPayload.toString('latin1'), /\/MediaBox\s*\[0 0 595\.28 841\.89\]/, 'A4 page');
      assertIdentityLayout(response.rawPayload);
      return pdfText(response.rawPayload).replace(/\u00a0/g, ' ');
    };
    const billed = await pdf();
    await t.test('fixed fee, extra, parts and total appear in billed PDF', () => {
      for (const figure of ['1.200,00', '200,00', '35,00', '1.435,00']) assert.ok(billed.includes(figure), `missing ${figure}`);
      assert.match(billed, /Situação: Faturado/); // client-facing state label, not the raw enum
    });
    await t.test('external invoice reference appears in billed PDF', () => assert.match(billed, /NF-PDF-123/));
    await t.test('billed PDF shows the invoice line with its amount, issue date and due date', () => {
      const invoiceLine = billed.split(/Fatura externa: /)[1]?.split(/Pagamento: |Detalhamento/)[0] ?? '';
      assert.match(invoiceLine, /^NF-PDF-123/);
      assert.match(invoiceLine, /R\$ 1\.435,00/, 'the invoice amount is on its own line, not only the closing total');
      assert.match(invoiceLine, /emitida em 30\/09\/2026/);
      assert.match(invoiceLine, /vencimento 30\/10\/2026/);
    });
    await t.test('client identity and complete contract appear on A4', () => {
      assert.match(billed.replace(/\s+/g, ' '), new RegExp(clientName));
      // H33: the A4 goes to the client, so its CNPJ is masked down to the branch suffix.
      assert.match(billed, /CNPJ do cliente:\s*\*{2}\.\*{3}\.\*{3}\/0001-81/);
      assert.doesNotMatch(billed, /CNPJ do cliente:\s*11\.222\.333/);
      assert.ok(billed.includes(contract.id), 'complete closing contract id');
      assert.doesNotMatch(billed, /CNPJ do pagador:/);
    });
    await t.test('every part is listed with its name and value above the parts total', () => {
      // The breakdown prints the parts total first; the itemised block follows the total line.
      const partsBlock = billed.split('Peças')[2]?.split('Nenhuma visita')[0] ?? '';
      assert.match(partsBlock, /Peça PDF/);
      assert.match(partsBlock, /R\$\s*35,00/);
      assert.match(partsBlock, /Total de visitas: R\$\s*200,00Total de peças: R\$\s*35,00/);
      // The part's own row names the day of the visit it was changed in (the visit is 2026-09-02);
      // the name and the day are emitted in sequence inside that row.
      assert.match(partsBlock, /Peça PDF[\s\S]{0,30}02\/09\/2026/);
    });
    await t.test('a billed closing shows no invented payment line', () => assert.doesNotMatch(billed, /Pagamento:/));
    ok(await req('POST', `/api/closings/${id}/payment`, { amountCents: 143500, payerCnpj: '11222333000181', pixReference: 'PIX-PDF-123' }));
    const paid = await pdf();
    await t.test('paid PDF contains its state and total', () => {
      assert.match(paid, /Situação: Pago/); // client-facing state label, not the raw enum
      assert.match(paid, /1\.435,00/);
    });
    await t.test('paid PDF retains the external invoice reference', () => assert.match(paid, /NF-PDF-123/));
    await t.test('paid PDF contains the payment reference', () => assert.match(paid, /PIX-PDF-123/));
    await t.test('paid PDF shows the payment line with its date, amount and payer CNPJ', () => {
      const paymentLine = paid.split(/Pagamento: /)[1]?.split(/Detalhamento/)[0] ?? '';
      assert.match(paymentLine, /^\d{2}\/\d{2}\/\d{4}/, 'the payment date leads the line');
      assert.match(paymentLine, /PIX PIX-PDF-123/);
      assert.match(paymentLine, /R\$ 1\.435,00/, 'the paid amount is on its own line');
      assert.match(paymentLine, /CNPJ do pagador:\s*11\.222\.333\/0001-81/);
    });
    await t.test('legacy missing and invalid identifiers remain explicit', async () => {
      ctx.db.prepare('UPDATE clients SET cnpj = NULL WHERE id = ?').run(client.id);
      ctx.db.prepare('UPDATE monthly_closings SET payer_cnpj = NULL WHERE id = ?').run(id);
      const missing = await pdf();
      assert.match(missing, /CNPJ do cliente:\s*Não informado/);
      assert.match(missing, /CNPJ do pagador:\s*Não informado/);
      assert.ok(missing.includes(contract.id));
      ctx.db.prepare("UPDATE monthly_closings SET payer_cnpj = '123' WHERE id = ?").run(id);
      const invalid = await pdf();
      assert.match(invalid, /CNPJ do pagador:\s*Inválido/);
    });
  } finally { await ctx.app.close(); }
});
