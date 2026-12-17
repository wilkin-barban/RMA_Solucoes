import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatCnpj, normalizeCnpj, validCnpj } from '../src/api.js';
import { blankContract, contractPayload, validateContractDraft } from '../src/modules/parameters/forms.js';
import { interpretControlQuestion } from '../src/modules/support-controls.mjs';
import { chatPlacement } from '../src/modules/support-placement.mjs';

// Auditoria funcional 16/12/2026 (QA-1612), fase 1: A1-A4 e notas de desenho.

test('A2: alphanumeric CNPJ validates with the official check-digit rule', () => {
  assert.equal(validCnpj('12.ABC.345/01DE-35'), true);
  assert.equal(validCnpj('12abc34501de35'), true);
  assert.equal(validCnpj('11.222.333/0001-81'), true);
  assert.equal(validCnpj('12.ABC.345/01DE-36'), false);
  assert.equal(validCnpj('00000000000000'), false);
  assert.equal(validCnpj('AAAAAAAAAAAA00'), false);
  assert.equal(validCnpj('12.ABC.345/01DE-3A'), false);
  assert.equal(normalizeCnpj('12.abc.345/01de-35'), '12ABC34501DE35');
  assert.equal(formatCnpj('12ABC34501DE35'), '12.ABC.345/01DE-35');
  assert.equal(formatCnpj('11222333000181'), '11.222.333/0001-81');
});

test('A1: 600,00 / 900,00 / 1.500,00 survive validation and payload in both flows', () => {
  const retainer = { ...blankContract(), mode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: '1', retainer: '600,00' };
  assert.equal(validateContractDraft(retainer), null);
  assert.equal(contractPayload(retainer).retainerFeeCents, 60000);
  for (const fee of ['900,00', '1.500,00']) {
    const fixed = { ...blankContract(), contractType: 'FIXED_MONTHLY', mode: 'RETAINER_WITH_INCLUDED_VISITS', monthlyFee: fee, paymentTermDays: '30' };
    assert.equal(validateContractDraft(fixed), null, fee);
    assert.equal(contractPayload(fixed).monthlyFeeCents, fee === '900,00' ? 90000 : 150000);
    assert.equal(contractPayload(fixed).billingMode, 'HOURLY_FROM_FIRST_VISIT');
  }
  // A refusal names the exact field instead of a generic invalid-data message.
  assert.equal(validateContractDraft({ ...blankContract(), contractType: 'FIXED_MONTHLY', monthlyFee: 'abc' }).field, 'monthlyFee');
  assert.equal(validateContractDraft({ ...retainer, includedVisits: '' }).field, 'includedVisits');
  assert.equal(validateContractDraft({ ...retainer, retainer: '1,234' }).field, 'retainer');
  assert.equal(validateContractDraft({ ...blankContract(), paymentTermDays: '' }).field, 'paymentTermDays');
});

test('A4: a CNPJ concept question is not routed to the Registrar control', () => {
  assert.equal(interpretControlQuestion('¿Por qué hace falta el CNPJ al registrar un cliente?', 'parameters', null), null);
  assert.equal(interpretControlQuestion('Para que serve o CNPJ do cliente?', 'parameters', null), null);
  // Explicit place/button hunts still resolve, including from Suporte.
  assert.equal(interpretControlQuestion('Mostrar Lançamentos', 'support', null)?.entry?.id, 'nav-entries');
  assert.equal(interpretControlQuestion('Onde fica Salvar lançamento?', 'entries', null)?.entry?.id, 'entries-save');
});

test('design: 44px main controls, mobile nav indicator, smaller mobile chat, photo download', async () => {
  const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(styles, /--control-h: 44px/);
  assert.match(styles, /\.app-nav::after/);
  const entries = await readFile(new URL('../src/modules/Entries.jsx', import.meta.url), 'utf8');
  assert.match(entries, /Baixar foto/);
  const placement = chatPlacement([340, 760], { left: 0, top: 0, width: 390, height: 844 });
  assert.ok(placement.width <= 340, `chat width ${placement.width}`);
  assert.ok(placement.maxHeight <= Math.round(844 * 0.62), `chat height ${placement.maxHeight}`);
});
