import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import * as pdf from '../src/services/pdf.js';

// The document is a binary PDF; its text lives in compressed content streams, so the assertions read
// the decoded glyph runs instead of scanning the raw bytes.
const streams = raw => {
  const found = [];
  for (let i = raw.indexOf('stream'); i !== -1; i = raw.indexOf('stream', i + 6)) {
    const start = i + 6 + (raw[i + 6] === 0x0d ? 2 : 1);
    const end = raw.indexOf('endstream', start);
    if (end < 0) continue;
    try { found.push(inflateSync(raw.subarray(start, end)).toString('latin1')); } catch { /* not a compressed content stream */ }
  }
  return found;
};
const pdfText = raw => streams(raw).map(stream => [...stream.matchAll(/<([0-9a-fA-F]+)>/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')).join('')).join('\n').normalize('NFC').replace(/\u00a0/g, ' ');

const visits = [
  { id: 'v1', date: '2026-01-03', start: '08:00', end: '10:00', attendance: 'BILLED', included: true, normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, amountCents: 0, schedule: null },
  { id: 'v2', date: '2026-01-10', start: '08:00', end: '09:30', attendance: 'BILLED', included: false, normalMinutes: 90, extraMinutes: 0, specialMinutes: 0, amountCents: 15000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 10000, extraRateCents: 15000, specialRateCents: 20000 } }
];
const summary = { month: '2026-01', entries: visits, totals: { normalMinutes: 90, extraMinutes: 0, specialMinutes: 0, totalMinutes: 90, amountCents: 115000 }, breakdown: { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 100000, includedVisits: 1, includedUsed: 1, excessVisits: 1, bands: { normal: { minutes: 90, rateCents: 10000, amountCents: 15000 }, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } }, visits } };
const options = { clientName: 'Cliente teste', closing: { id: '12345678-abcd', created_at: '2026-02-02T10:00:00.000Z' } };

test('modelo de fatura explica abono, visitas, faixas e identidade sem endereço', () => {
  const model = pdf.invoiceModel(summary, options);
  assert.equal(model.number, '12345678');
  assert.equal(model.issueDate, '2026-02-02');
  assert.equal(model.period, '2026-01');
  assert.equal(model.client, 'Cliente teste');
  assert.equal(model.retainerFeeCents, 100000);
  assert.equal(model.excessVisits, 1);
  assert.deepEqual(model.includedVisits.map(({ date, start, end }) => ({ date, start, end })), [{ date: '2026-01-03', start: '08:00', end: '10:00' }]);
  assert.match(JSON.stringify(model.includedVisits), /incluída na cota/i);
  assert.deepEqual(model.bands[0], { label: 'Normal', minutes: 90, rateCents: 10000, amountCents: 15000 });
  assert.equal(model.totalCents, 115000);
  const text = JSON.stringify(model);
  for (const term of ['CNPJ', 'IE', 'Simples Nacional', 'WhatsApp', 'vigência', 'arredondamento', '2026-01-01']) assert.match(text, new RegExp(term, 'i'));
  assert.doesNotMatch(text, /endereço|endereco|rua pedro|81330-620/i);
});

test('faturas antigas sem breakdown derivam faixas e tarifas mistas das visitas', () => {
  const second = { ...visits[1], id: 'v3', normalMinutes: 60, amountCents: 12000, schedule: { ...visits[1].schedule, effectiveFrom: '2026-01-15', normalRateCents: 12000 } };
  const model = pdf.invoiceModel({ month: '2026-01', entries: [...visits, second], totals: { amountCents: 27000 } }, options);
  assert.deepEqual(model.bands[0], { label: 'Normal', minutes: 150, rateCents: null, mixedRates: true, amountCents: 27000 });
});

test('PDF é binário PDF', async () => {
  const output = await pdf.buildClosingPdf({ ...options, summary });
  assert.equal(output.subarray(0, 5).toString(), '%PDF-');
});

test('a hora contract lists absences, unbilled services and hourly visits with their records', () => {
  const rows = [
    { id: 'h1', date: '2026-01-02', start: '08:00', end: '12:00', attendance: 'BILLED', included: false, normalMinutes: 240, extraMinutes: 0, specialMinutes: 0, amountCents: 40000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 10000, extraRateCents: 15000, specialRateCents: 20000 } },
    { id: 'h2', date: '2026-01-05', start: '08:00', end: '10:00', attendance: 'UNBILLED_SERVICE', included: false, normalMinutes: 120, extraMinutes: 0, specialMinutes: 0, amountCents: 0, schedule: null },
    { id: 'h3', date: '2026-01-06', start: null, end: null, attendance: 'ABSENCE', included: false, normalMinutes: 0, extraMinutes: 0, specialMinutes: 0, amountCents: 0, schedule: null }
  ];
  const hourly = { month: '2026-01', entries: rows, totals: { normalMinutes: 360, extraMinutes: 0, specialMinutes: 0, totalMinutes: 360, amountCents: 40000 }, breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0, includedVisits: 0, includedUsed: 0, excessVisits: 0, bands: { normal: { minutes: 360, rateCents: 10000, amountCents: 60000 }, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } }, visits: rows } };
  const model = pdf.invoiceModel(hourly, { clientName: 'Cliente teste', closing: { id: 'abcdef12', created_at: '2026-02-02T10:00:00.000Z' } });
  assert.equal(model.retainerFeeCents, null);
  assert.equal(model.excessVisits, null);
  assert.equal(model.includedQuota, null);
  assert.deepEqual(model.visitRows.map(row => row.label), ['cobrada', 'sem cobrança', 'ausência']);
  assert.deepEqual(model.visitRows.map(row => row.amountCents), [40000, 0, 0]);
});

test('mixed rates itemize each visit bands in the invoice', () => {
  const rows = [
    { id: 'm1', date: '2026-01-02', start: '08:00', end: '14:00', attendance: 'BILLED', included: false, normalMinutes: 360, extraMinutes: 0, specialMinutes: 0, amountCents: 60000, schedule: { effectiveFrom: '2026-01-01', normalRateCents: 10000, extraRateCents: 15000, specialRateCents: 20000 } },
    { id: 'm2', date: '2026-01-20', start: '08:00', end: '14:00', attendance: 'BILLED', included: false, normalMinutes: 360, extraMinutes: 0, specialMinutes: 0, amountCents: 72000, schedule: { effectiveFrom: '2026-01-16', normalRateCents: 12000, extraRateCents: 15000, specialRateCents: 20000 } }
  ];
  const mixed = { month: '2026-01', entries: rows, totals: { normalMinutes: 720, extraMinutes: 0, specialMinutes: 0, totalMinutes: 720, amountCents: 132000 }, breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', retainerFeeCents: 0, includedVisits: 0, includedUsed: 0, excessVisits: 0, bands: { normal: { minutes: 720, rateCents: null, mixedRates: true, amountCents: 132000 }, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } }, visits: rows } };
  const model = pdf.invoiceModel(mixed, { clientName: 'Cliente teste', closing: { id: 'fedcba98', created_at: '2026-02-02T10:00:00.000Z' } });
  assert.equal(model.mixedRates, true);
  assert.equal(model.includedQuota, null);
  assert.match(model.visitRows[0].detail, /Normal 06h00 × R\$\s*100,00/);
  assert.match(model.visitRows[1].detail, /Normal 06h00 × R\$\s*120,00/);
});

test('old snapshots without breakdown do not assert a charge classification', () => {
  const rows = [
    { id: 'o1', date: '2026-01-02', start: '08:00', end: '12:00', attendance: 'BILLED', normalMinutes: 240, extraMinutes: 0, specialMinutes: 0, amountCents: 0, schedule: null }
  ];
  const legacy = { month: '2026-01', entries: rows, totals: { normalMinutes: 240, extraMinutes: 0, specialMinutes: 0, totalMinutes: 240, amountCents: 0 } };
  const model = pdf.invoiceModel(legacy, { clientName: 'Cliente teste', closing: { id: '01234567', created_at: '2026-02-02T10:00:00.000Z' } });
  assert.equal(model.classified, false);
  assert.equal(model.visitRows[0].label, 'classificação indisponível');
  assert.equal(model.visitRows[0].amountCents, 0);
});

test('invoice shows the contract identifier, closing state and draft warning', () => {
  const model = pdf.invoiceModel({ ...summary, contractId: 'abcdef12-0000' }, { clientName: 'Cliente teste', closing: { id: '12345678-abcd', state: 'DRAFT', created_at: '2026-02-02T10:00:00.000Z' } });
  assert.equal(model.contractId, 'abcdef12-0000');
  const full = pdf.invoiceModel({ ...summary, contractId: '03b241ee-468c-4a7d-b01e-425a16ec78bd' }, options);
  assert.equal(full.contractId, '03b241ee-468c-4a7d-b01e-425a16ec78bd');
  const twin = pdf.invoiceModel({ ...summary, contractId: 'abcdef12-9999' }, options);
  assert.notEqual(twin.contractId, model.contractId);
  assert.equal(pdf.invoiceModel({ ...summary, contractId: null }, options).contractId, 'Não informado');
  assert.equal(model.state, 'DRAFT');
  assert.equal(model.draft, true);
  const sent = pdf.invoiceModel({ ...summary, contractId: 'abcdef12-0000' }, { clientName: 'Cliente teste', closing: { id: '12345678-abcd', state: 'SENT', created_at: '2026-02-02T10:00:00.000Z' } });
  assert.equal(sent.draft, false);
});

// H33: the A4 document goes to the client, so the client's own CNPJ is shown masked — only the
// branch suffix stays readable — and the parts are itemized with their name and value instead of
// appearing as a single total line.
test('the client CNPJ is masked in the A4 document, keeping only the branch suffix', async () => {
  const output = await pdf.buildClosingPdf({ ...options, clientCnpj: '11222333000181', summary: { ...summary, parts: [], partsTotalCents: 0 } });
  const text = pdfText(output);
  assert.match(text, /CNPJ do cliente:\s*\*{2}\.\*{3}\.\*{3}\/0001-81/);
  assert.doesNotMatch(text, /CNPJ do cliente:\s*11\.222\.333/);
});

test('every part is listed with its name and value, and the parts total still closes the breakdown', async () => {
  const parts = [
    { id: 'p1', name: 'Correia Teste QA', costCents: 8550 },
    { id: 'p2', name: 'Resistência Teste QA', costCents: 15000 }
  ];
  const output = await pdf.buildClosingPdf({ ...options, clientCnpj: '11222333000181', summary: { ...summary, parts, partsTotalCents: 23550 } });
  const text = pdfText(output);
  assert.match(text, /Correia Teste QA/);
  assert.match(text, /R\$\s*85,50/);
  assert.match(text, /Resistência Teste QA/);
  assert.match(text, /R\$\s*150,00/);
  assert.match(text, /Peças[\s\S]{0,80}R\$\s*235,50/);
});

test('a closing without parts lists none and keeps no empty parts heading', async () => {
  const output = await pdf.buildClosingPdf({ ...options, clientCnpj: '11222333000181', summary: { ...summary, parts: [], partsTotalCents: 0 } });
  const text = pdfText(output);
  assert.match(text, /Peças: nenhuma peça registrada no período\./);
  assert.match(text, /Total de visitas: R\$\s*150,00Total de peças: R\$\s*0,00/);
});

test('A4 labels visita subtotals from frozen billed amounts in each modality, not reference bands', async () => {
  for (const [modality, subtotal, fee, parts, total, label, totalLabel] of [
    ['HOURLY_FROM_FIRST_VISIT', 529067, 0, 23550, 552617, '5.290,67', '5.526,17'],
    ['FIXED_MONTHLY', 53000, 50000, 9500, 112500, '530,00', '1.125,00'],
    ['RETAINER_WITH_INCLUDED_VISITS', 165800, 80000, 32000, 277800, '1.658,00', '2.778,00']
  ]) {
    const frozen = {
      ...summary, state: 'PAID', totals: { ...summary.totals, amountCents: total },
      parts: [{ name: 'Peça de teste', costCents: parts }], partsTotalCents: parts,
      breakdown: {
        ...summary.breakdown, modality, retainerFeeCents: modality === 'RETAINER_WITH_INCLUDED_VISITS' ? fee : 0,
        ...(modality === 'FIXED_MONTHLY' ? { fixedFeeCents: fee } : {}),
        visits: [visits[0], { ...visits[1], amountCents: subtotal }]
      }
    };
    const text = pdfText(await pdf.buildClosingPdf({ ...options, summary: frozen }));
    assert.ok(text.includes('Total de visitas: R$ ' + label + 'Total de peças:'));
    assert.ok(text.includes('Total a faturarR$ ' + totalLabel));
    assert.equal(pdf.invoiceModel(frozen, options).totalCents, total);
  }
});

test('A4 does not invent a subtotal for a legacy snapshot missing a billed amount', async () => {
  const old = { ...summary, entries: [{ ...visits[0], amountCents: undefined }], breakdown: undefined };
  const text = pdfText(await pdf.buildClosingPdf({ ...options, summary: old }));
  assert.match(text, /Total de visitas: Não disponível/);
});
