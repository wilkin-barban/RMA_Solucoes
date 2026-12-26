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
    { id: 'p1', entryId: 'v2', name: 'Correia Teste QA', costCents: 8550 },
    { id: 'p2', entryId: 'v1', name: 'Resistência Teste QA', costCents: 15000 }
  ];
  const output = await pdf.buildClosingPdf({ ...options, clientCnpj: '11222333000181', summary: { ...summary, parts, partsTotalCents: 23550 } });
  const text = pdfText(output);
  assert.match(text, /Correia Teste QA/);
  assert.match(text, /R\$\s*85,50/);
  assert.match(text, /Resistência Teste QA/);
  assert.match(text, /R\$\s*150,00/);
  assert.match(text, /Peças[\s\S]{0,80}R\$\s*235,50/);
  // Each part's row also names the day of the visit it was changed in: v2 is 10/01, v1 is 03/01,
  // and the three cells of a row are emitted in sequence (name, visit day, value).
  assert.match(text, /Correia Teste QA[\s\S]{0,30}10\/01\/2026[\s\S]{0,30}R\$\s*85,50/);
  assert.match(text, /Resistência Teste QA[\s\S]{0,30}03\/01\/2026[\s\S]{0,30}R\$\s*150,00/);
});

test('the invoice model crosses each part with the date of its visit and invents none', () => {
  const model = pdf.invoiceModel({ ...summary, partsTotalCents: 23650, parts: [
    { id: 'p1', entryId: 'v2', name: 'Correia Teste QA', costCents: 8550 },
    { id: 'p2', entryId: 'v1', name: 'Resistência Teste QA', costCents: 15000 },
    { id: 'p3', entryId: 'visita-sumida', name: 'Peça antiga', costCents: 100 },
    { id: 'p4', name: 'Peça legada', costCents: 50 }
  ] }, options);
  assert.deepEqual(model.parts.map(part => part.date), ['2026-01-10', '2026-01-03', null, null]);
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
    const output = await pdf.buildClosingPdf({ ...options, summary: frozen });
    assert.equal(pageContents(output).length, 1, modality);
    const text = pdfText(output);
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

function hourlyR7Fixture() {
  const schedule = { effectiveFrom: '2026-12-01', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000 };
  const rows = [
    ['01', '08:00', '12:00', 'BILLED', 240, 0, 0, 80000],
    ['02', '16:00', '20:10', 'BILLED', 120, 130, 0, 101967],
    ['05', '08:00', '14:00', 'BILLED', 0, 360, 0, 171600],
    ['06', '09:00', '11:00', 'UNBILLED_SERVICE', 0, 0, 120, 0],
    ['07', '07:30', '12:00', 'BILLED', 180, 0, 30, 76500],
    ['08', '23:00', '02:00', 'BILLED', 0, 0, 180, 99000],
    ['09', null, null, 'ABSENCE', 0, 0, 0, 0],
  ].map(([day, start, end, attendance, normalMinutes, extraMinutes, specialMinutes, amountCents]) => ({
    date: '2026-12-' + day, start, end, attendance, normalMinutes, extraMinutes, specialMinutes, amountCents,
    workedMinutes: normalMinutes + extraMinutes + specialMinutes, schedule: attendance === 'ABSENCE' ? null : schedule,
  }));
  return {
    clientName: 'Cliente sintético R7', clientCnpj: '11222333000181',
    closing: {
      id: 'test-r7-synthetic', contract_id: '00000000-0000-4000-8000-000000000001', created_at: '2026-12-09', state: 'PAID',
      invoice_number: 'NF-TESTE-01', invoice_total_cents: 552617, invoice_issued_at: '2026-12-09', due_date: '2026-12-09',
      paid_at: '2026-12-09', paid_amount_cents: 552617, pix_reference: 'SINTETICO', payer_cnpj: '11222333000181',
    },
    summary: {
      month: '2026-12', state: 'PAID', totals: { amountCents: 552617 },
      parts: [{ name: 'Correia sintética', costCents: 8550 }, { name: 'Resistência sintética', costCents: 15000 }], partsTotalCents: 23550,
      breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: rows },
    },
  };
}

const pageContents = raw => {
  const binary = raw.toString('latin1');
  const pages = [...binary.matchAll(/\/Type \/Page\b[^]*?\/Contents (\d+) 0 R/g)];
  return pages.map(([, ref]) => {
    const start = binary.indexOf('\n' + ref + ' 0 obj\n');
    assert.notEqual(start, -1, 'page content object exists');
    const end = binary.indexOf('endobj', start);
    const decoded = streams(raw.subarray(start, end));
    assert.equal(decoded.length, 1, 'page has a decodable content stream');
    return decoded[0];
  });
};

test('R7: a paid hourly closing with seven visits and two parts fits one A4 page', async () => {
  const output = await pdf.buildClosingPdf(hourlyR7Fixture());
  const text = pdfText(output);
  assert.equal(pageContents(output).length, 1);
  assert.match(text, /Total de visitas: R\$\s*5\.290,67Total de peças: R\$\s*235,50/);
  assert.match(text, /Total a faturarR\$\s*5\.526,17/);
  for (const label of ['Fatura externa', 'Pagamento', 'Correia sintética', 'Resistência sintética', 'ausência', 'Como foi calculado', 'Prestador', 'Simples Nacional']) assert.ok(text.includes(label), label);
});

test('R7: a genuinely long A4 has multiple populated pages and keeps its final section', async () => {
  const data = hourlyR7Fixture();
  const sample = data.summary.breakdown.visits[1];
  data.summary.breakdown.visits.push(...Array.from({ length: 35 }, () => ({ ...sample })));
  const output = await pdf.buildClosingPdf(data);
  const contents = pageContents(output);
  assert.ok(contents.length > 1);
  for (const page of contents) assert.match(page, /\bT[Jj]\b/, 'every page contains visible text');
  const text = pdfText(output);
  assert.equal((text.match(/16:00.20:10/g) ?? []).length, 36);
  assert.match(text, /Prestador[\s\S]*Simples Nacional/);
});

// Empresarial layout: brand logo in the header, Portuguese state label and a paginated footer,
// without changing any amount (the model assertions above stay the source of truth for values).
test('the A4 header embeds the RMA logo asset shipped inside the backend package', async () => {
  const asset = new URL('../src/assets/logo-rma.png', import.meta.url);
  const logo = await import('node:fs').then(fs => fs.readFileSync(asset));
  assert.equal(logo.subarray(1, 4).toString(), 'PNG');
  assert.ok(logo.length > 1000 && logo.length < 100_000, 'print-sized logo, not the 350 KB concept file');
  const output = await pdf.buildClosingPdf({ ...options, summary });
  assert.match(output.toString('latin1'), /\/Subtype \/Image/, 'logo image XObject embedded');
  // The API image only copies packages/backend, so the asset must live there to reach production.
  const dockerfile = await import('node:fs').then(fs => fs.readFileSync(new URL('../../../docker/Dockerfile.api', import.meta.url), 'utf8'));
  assert.match(dockerfile, /COPY packages\/backend packages\/backend/);
});

test('the A4 shows the document title, Portuguese state and page footer', async () => {
  const output = await pdf.buildClosingPdf({ ...options, closing: { ...options.closing, state: 'PAID' }, summary });
  const text = pdfText(output);
  assert.match(text, /FATURA DE SERVIÇOS/);
  assert.match(text, /Competência 01\/2026 · Pago/);
  assert.match(text, /Situação: Pago/);
  assert.doesNotMatch(text, /Situação: PAID/);
  assert.match(text, /Página 1 de 1/);
});

test('a long A4 repeats the running header, table header and paginated footer', async () => {
  const data = hourlyR7Fixture();
  const sample = data.summary.breakdown.visits[1];
  data.summary.breakdown.visits.push(...Array.from({ length: 35 }, () => ({ ...sample })));
  const text = pdfText(await pdf.buildClosingPdf(data));
  assert.match(text, /Página 2 de \d+/);
  assert.ok((text.match(/Classificação/g) ?? []).length >= 2, 'visits table header repeats after the page break');
  assert.ok((text.match(/RMA Soluções Industriais/g) ?? []).length >= 1, 'running header on continuation pages');
});

test('auditoria final 17/12: a faixa do abono valora só o excedente, sem mudar o total', async () => {
  const schedule = { effectiveFrom: '2026-12-01', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000 };
  const visit = (id, date, included, amountCents) => ({ id, date, start: '08:00', end: '10:00', attendance: 'BILLED',
    normalMinutes: 120, extraMinutes: 0, specialMinutes: 0, workedMinutes: 120, included, amountCents, schedule });
  // Snapshot as stored before the fix: the Normal band valued the quota too.
  const frozen = { month: '2026-12', totals: { amountCents: 120000 }, parts: [], partsTotalCents: 0,
    breakdown: { modality: 'RETAINER_WITH_INCLUDED_VISITS', retainerFeeCents: 80000, includedVisits: 2, includedUsed: 2, excessVisits: 1,
      bands: { normal: { minutes: 360, rateCents: 20000, amountCents: 120000 }, extra: { minutes: 0, rateCents: null, amountCents: 0 }, special: { minutes: 0, rateCents: null, amountCents: 0 } },
      visits: [visit('1', '2026-12-14', true, 0), visit('2', '2026-12-15', true, 0), visit('3', '2026-12-16', false, 40000)] } };
  const model = pdf.invoiceModel(frozen, options);
  assert.deepEqual(model.bands[0], { label: 'Normal', minutes: 360, rateCents: 20000, amountCents: 40000 }, 'minutes cover everyone, value is the excess only');
  assert.equal(model.retainerFeeCents, 80000);
  assert.equal(model.visitSubtotalCents, 40000);
  assert.equal(model.totalCents, 120000, 'the frozen total is never recomputed');
  assert.match(model.notes.join(' '), /valor por faixa considera apenas as visitas excedentes, porque as incluídas já estão no abono mensal/);
  const text = pdfText(await pdf.buildClosingPdf({ ...options, summary: frozen }));
  assert.match(text, /Normal06h00R\$\s*200,00R\$\s*400,00/);
  assert.match(text, /Abono mensalR\$\s*800,00/);
  assert.match(text, /Total a faturarR\$\s*1\.200,00/);
});
